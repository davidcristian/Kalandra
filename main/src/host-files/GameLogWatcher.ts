import { promises as fs, watchFile, unwatchFile } from "fs";
import path from "path";
import { app } from "electron";
import { steamLibraryFile, steamLogFiles } from "./steam-logs";
import { guessFileLocation } from "./utils";
import type { LogProblem } from "../../../ipc/screen-reading";
import { ServerEvents } from "../server";
import { Logger } from "../RemoteLogger";
import { LineSplitter } from "./LineSplitter";
import { lastAreaLine } from "./last-area";

/** Returns the standalone and Steam paths of the game's Client.txt on a platform, and on macOS that of the native client. */
export function defaultLogFiles(platform: NodeJS.Platform): string[] {
  if (platform === "win32") {
    return [
      "C:\\Program Files (x86)\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt",
      "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt",
    ];
  }
  if (platform === "linux") {
    return [
      path.join(
        app.getPath("home"),
        ".wine/drive_c/Program Files (x86)/Grinding Gear Games/Path of Exile 2/logs/Client.txt",
      ),
      path.join(
        app.getPath("home"),
        ".local/share/Steam/steamapps/common/Path of Exile 2/logs/Client.txt",
      ),
    ];
  }
  if (platform === "darwin") {
    return [
      path.join(
        app.getPath("appData"),
        "Path of Exile 2/Cache/Logs/Client.txt",
      ),
    ];
  }
  return [];
}

/** Below this time since the last line, the game that wrote the log can still run, and the player be in its last area. */
export const AREA_MAX_AGE_MS = 60 * 60 * 1000;

// The path holds no file between a delete and the game writing the file again. Windows fails an
// open with EPERM while the delete runs (measured on Node 24).
async function ifExists<T>(operation: Promise<T>): Promise<T | null> {
  try {
    return await operation;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    if (code === "EPERM" && process.platform === "win32") return null;
    throw err;
  }
}

/** Calls `onChange` when the file at a path changes on disk. */
export interface FileWatch {
  watch: (file: string, onChange: () => Promise<void>) => void;
  unwatch: (file: string) => void;
}

const pollFile: FileWatch = {
  watch: (file, onChange) => {
    // A zone change shows in the overlay only after a poll, and a poll is one stat() call
    watchFile(file, { interval: 100 }, () => {
      void onChange();
    });
  },
  unwatch: (file) => {
    unwatchFile(file);
  },
};

interface WatchState {
  offset: number;
  path: string;
  file: fs.FileHandle;
  isReading: boolean;
  readBuff: Buffer;
  lines: LineSplitter;
}

export class GameLogWatcher {
  // The logFile whose file is open or opening; null makes the next restart open it again
  private _wantedPath: string | null = null;
  private _state: WatchState | null = null;
  /** Whether the open log was old, and the game wrote nothing to it since. */
  private _isOutdated = false;

  constructor(
    private server: ServerEvents,
    private logger: Logger,
    private possiblePaths: readonly string[] = defaultLogFiles(
      process.platform,
    ),
    private files: FileWatch = pollFile,
    private steamLibraries = steamLibraryFile(process.platform),
  ) {}

  /** Follows the log at the path, or in a default folder, and tells the page what is wrong with it. */
  async restart(logFile: string, readLog: boolean) {
    await this.follow(logFile, readLog);
    const isMissing = readLog && this._state === null;
    this.sendProblem(isMissing ? "not-found" : null);
  }

  private sendProblem(problem: LogProblem | null) {
    const isOutdated = this._state !== null && this._isOutdated;
    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::log-problem",
      payload: { problem: isOutdated ? "outdated" : problem },
    });
  }

  private async follow(logFile: string, readLog: boolean) {
    if (!readLog) {
      this.logger.write("info [GameLogWatcher] disabled");
      this._wantedPath = null;
      await this.closeFile();
      return;
    }

    if (this._wantedPath !== logFile) {
      this._wantedPath = logFile;
      await this.closeFile();
    } else {
      return;
    }

    if (!logFile.length) {
      const { paths, found: guessedPath } = await this.findLogFile();
      // Another restart changed the path while this one looked for the file
      if (this._wantedPath !== logFile) return;
      if (guessedPath) {
        logFile = guessedPath;
      } else {
        this._wantedPath = null;
        if (guessedPath === null) {
          this.logger.write(
            "error [GameLogWatcher] Found 2 log files, please enter one into settings:",
          );
          for (const path of paths) {
            this.logger.write(`\n ${path}`);
          }
        } else {
          this.logger.write("error [GameLogWatcher] No log file found");
        }
        return;
      }
    }

    try {
      const file = await fs.open(logFile, "r");
      const stats = await file.stat();
      // A log that another install of the game left keeps its last area for good
      const isRecent = Date.now() - stats.mtimeMs < AREA_MAX_AGE_MS;
      const line = isRecent ? await lastAreaLine(file, stats.size) : null;
      if (line !== null) {
        this.server.sendEventTo("broadcast", {
          name: "MAIN->CLIENT::last-area",
          payload: { line },
        });
      }
      this.files.watch(logFile, this.handleFileChange.bind(this));
      this._state = {
        path: logFile,
        file,
        offset: stats.size,
        isReading: false,
        readBuff: Buffer.allocUnsafe(64 * 1024),
        lines: new LineSplitter(this.logger),
      };
      this._isOutdated = !isRecent;
    } catch (err) {
      this._wantedPath = null;
      this.logger.write(
        `error [GameLogWatcher] Failed to watch file: ${(err as Error).message}`,
      );
    }
  }

  /** Looks in the default folders, and only without a file there in Steam's other library folders. */
  private async findLogFile() {
    const logUnreadable = (message: string) => {
      this.logger.write(
        `warn [GameLogWatcher] Cannot read a default log file: ${message}`,
      );
    };
    const found = await guessFileLocation(this.possiblePaths, logUnreadable);
    if (found !== undefined) return { paths: this.possiblePaths, found };
    const inSteam = (await steamLogFiles(this.steamLibraries)).filter(
      (file) => !this.possiblePaths.includes(file),
    );
    return {
      paths: inSteam,
      found: await guessFileLocation(inSteam, logUnreadable),
    };
  }

  private async closeFile() {
    const state = this._state;
    if (!state) return;
    // Cleared before the close so that a read still running stops after its current chunk
    this._state = null;
    this.files.unwatch(state.path);
    await state.file.close();
  }

  // The user can empty or delete the log while it is open, and the game then writes a new one
  private async followFile(state: WatchState) {
    const open = await state.file.stat({ bigint: true });
    const onDisk = await ifExists(fs.stat(state.path, { bigint: true }));
    const isReplaced =
      onDisk !== null && (onDisk.ino !== open.ino || onDisk.dev !== open.dev);
    // A delete between the stat and the open leaves the open file in use
    const file = isReplaced ? await ifExists(fs.open(state.path, "r")) : null;
    if (file) {
      if (this._state !== state) {
        await file.close();
        return;
      }
      const replaced = state.file;
      state.file = file;
      await replaced.close();
      this.logger.write(
        "info [GameLogWatcher] The log file was replaced, reading the new file from the start",
      );
    } else if (open.size < BigInt(state.offset)) {
      this.logger.write(
        "info [GameLogWatcher] The log file got shorter, reading it again from the start",
      );
    } else {
      return;
    }
    state.offset = 0;
    state.lines.reset();
  }

  private async handleFileChange() {
    if (this._state && !this._state.isReading) {
      this._state.isReading = true;
      await this.readToEOF(this._state);
    }
  }

  private async readToEOF(state: WatchState) {
    try {
      await this.followFile(state);
      while (this._state === state) {
        const { file, readBuff, offset } = state;
        const { bytesRead } = await file.read(
          readBuff,
          0,
          readBuff.length,
          offset,
        );
        if (!bytesRead) break;

        state.offset += bytesRead;
        if (this._isOutdated) {
          this._isOutdated = false;
          this.sendProblem(null);
        }
        const lines = state.lines.push(readBuff.subarray(0, bytesRead));
        if (lines.length) {
          this.server.sendEventTo("broadcast", {
            name: "MAIN->CLIENT::game-log",
            payload: { lines },
          });
        }
      }
    } catch (err) {
      this.logger.write(
        `error [GameLogWatcher] Failed to read the log file: ${(err as Error).message}`,
      );
    } finally {
      state.isReading = false;
    }
  }
}
