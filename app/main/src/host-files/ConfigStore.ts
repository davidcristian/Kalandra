import type { ServerEvents } from "../server";
import type { Logger } from "../RemoteLogger";
import type { ConfigProblem } from "../../../ipc/config-problem";
import { app } from "electron";
import fs from "fs/promises";
import path from "path";
import { setTimeout as sleep } from "timers/promises";
import { configFault } from "../payload-checks";

export interface ConfigFiles {
  readFile: (file: string) => Promise<string>;
  writeFile: (file: string, contents: string) => Promise<void>;
  copyFile: (from: string, to: string) => Promise<void>;
  rename: (from: string, to: string) => Promise<void>;
}

/** What `load()` returns: the text of config.json, or null and the reason when the file exists but is not used. */
export interface LoadedConfig {
  contents: string | null;
  problem: ConfigProblem | null;
}

async function writeFlushed(file: string, contents: string | Uint8Array) {
  const handle = await fs.open(file, "w");
  try {
    await handle.writeFile(contents);
    // Without the flush, a power loss soon after the rename can leave an empty file
    await handle.sync();
  } finally {
    await handle.close();
  }
}

const diskFiles: ConfigFiles = {
  readFile: async (file) => await fs.readFile(file, "utf8"),
  writeFile: writeFlushed,
  copyFile: async (from, to) => {
    await writeFlushed(to, await fs.readFile(from));
  },
  rename: fs.rename,
};

// Windows fails a rename over a file that any program has open, such as a backup tool reading
// config.json, with EPERM (measured on Node 24); the retries give it 750 ms to close the file
const RENAME_RETRY_DELAYS_MS = [50, 100, 200, 400];

/** Waits the given number of milliseconds. */
type Wait = (ms: number) => Promise<void>;

async function renameWithRetry(
  files: ConfigFiles,
  wait: Wait,
  from: string,
  to: string,
) {
  for (const delay of RENAME_RETRY_DELAYS_MS) {
    try {
      await files.rename(from, to);
      return;
    } catch {
      await wait(delay);
    }
  }
  await files.rename(from, to);
}

function isMissingFile(err: unknown): boolean {
  return err instanceof Error && "code" in err && err.code === "ENOENT";
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Returns the name next to `file` that a copy or a config.json that is no config gets, with the time in it. */
function backupPath(file: string, kind = "broken"): string {
  const time = new Date().toISOString().replace(/[:.]/g, "-");
  return path.join(path.dirname(file), `config-${kind}-${time}.json`);
}

/** The number of copies from before a repair that stay beside config.json. */
const KEPT_REPAIR_COPIES = 5;

const REPAIR_COPY =
  /^config-before-repair-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.json$/;

/** Deletes the oldest copies from before a repair, but never `latest`, whose name is not the last one after the clock was set back. */
async function removeOldRepairCopies(latest: string): Promise<void> {
  const folder = path.dirname(latest);
  const names = await fs.readdir(folder);
  const others = names
    .filter((name) => REPAIR_COPY.test(name) && name !== path.basename(latest))
    .sort();
  for (const name of others.slice(0, 1 - KEPT_REPAIR_COPIES)) {
    await fs.rm(path.join(folder, name));
  }
}

export class ConfigStore {
  // A dev run keeps its own file, which starts as a copy of config.json, so it never changes the user's config
  private readonly devRun = Boolean(process.env.VITE_DEV_SERVER_URL);

  private readonly cfgPath = path.join(
    app.getPath("userData"),
    "apt-data",
    this.devRun ? "config.dev.json" : "config.json",
  );

  // Set while the last read of the file failed, so the page has the defaults and a save would replace the file
  private readFailed = false;

  // Where the next save first copies the file, set while the page has a repaired config of it
  private repairCopy: string | null = null;

  // Each read and write of the file starts after the previous one ends
  private queue: Promise<void> = Promise.resolve();

  constructor(
    server: ServerEvents,
    private readonly logger: Logger,
    private readonly files: ConfigFiles = diskFiles,
    private readonly wait: Wait = sleep,
  ) {
    server.onEventAnyClient("CLIENT->MAIN::save-config", (cfg) => {
      void this.enqueue(async () => {
        await this.save(cfg.contents);
      }); // save() logs a failed write
      server.sendEventTo("broadcast", {
        name: "MAIN->CLIENT::config-changed",
        payload: { contents: cfg.contents },
      });
    });
    server.onEventAnyClient("CLIENT->MAIN::config-repaired", () => {
      this.repairCopy ??= backupPath(this.cfgPath, "before-repair");
    });
  }

  async load(): Promise<LoadedConfig> {
    return await this.enqueue(async () => {
      let contents: string;
      try {
        contents = await this.files.readFile(this.cfgPath);
      } catch (err) {
        if (isMissingFile(err)) {
          this.readFailed = false;
          const contents = this.devRun ? await this.readUserConfig() : null;
          return { contents, problem: null };
        }
        return this.readFailure(err);
      }
      const fault = configFault(contents);
      if (fault) return await this.moveAside(fault);
      this.readFailed = false;
      return { contents, problem: null };
    });
  }

  /** Copies the saved config to a file beside it, which nothing deletes. Without a saved config there is no copy. */
  async backUp(): Promise<void> {
    await this.enqueue(async () => {
      try {
        const backup = backupPath(this.cfgPath, "before-import");
        await fs.copyFile(this.cfgPath, backup);
      } catch (err) {
        if (!isMissingFile(err)) throw err;
      }
    });
  }

  /** Returns config.json as the first config of a dev run, or null when it is missing, unreadable or no config. */
  private async readUserConfig(): Promise<string | null> {
    const file = path.join(path.dirname(this.cfgPath), "config.json");
    try {
      const contents = await this.files.readFile(file);
      return configFault(contents) ? null : contents;
    } catch (err) {
      if (!isMissingFile(err)) {
        this.logger.write(
          `warn [ConfigStore] Failed to read ${file} for the dev run, which starts from the default settings: ${errorMessage(err)}`,
        );
      }
      return null;
    }
  }

  private readFailure(err: unknown): LoadedConfig {
    this.readFailed = true;
    const message = errorMessage(err);
    this.logger.write(
      `error [ConfigStore] Failed to read ${this.cfgPath}: ${message}. The page uses the default settings, and no save replaces the file until a read of it succeeds`,
    );
    return {
      contents: null,
      problem: { reason: "unreadable", file: this.cfgPath, message },
    };
  }

  // The page then starts from the defaults, and its first save writes a new config.json
  private async moveAside(fault: string): Promise<LoadedConfig> {
    const backup = backupPath(this.cfgPath);
    try {
      await renameWithRetry(this.files, this.wait, this.cfgPath, backup);
    } catch (err) {
      return this.readFailure(
        new Error(`${fault}, and moving it failed: ${errorMessage(err)}`),
      );
    }
    this.readFailed = false;
    this.logger.write(
      `warn [ConfigStore] ${this.cfgPath} is no config, because ${fault}, so it was moved to ${backup} and the page uses the default settings`,
    );
    return {
      contents: null,
      problem: { reason: "no-config", file: this.cfgPath, backup },
    };
  }

  /** Copies the file that the page repaired a part of, before the first save replaces it. A dev run can have none yet. */
  private async copyBeforeRepair(copy: string): Promise<void> {
    try {
      await this.files.copyFile(this.cfgPath, copy);
    } catch (err) {
      if (isMissingFile(err)) return;
      throw err;
    }
    this.logger.write(
      `warn [ConfigStore] A part of ${this.cfgPath} was not usable, so the file as it was is kept as ${copy}`,
    );
    try {
      await removeOldRepairCopies(copy);
    } catch (err) {
      this.logger.write(
        `warn [ConfigStore] Failed to delete an old copy of the config: ${errorMessage(err)}`,
      );
    }
  }

  private async enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    // A failed task still lets the next one run; its caller gets the error from result
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return await result;
  }

  private async save(contents: string) {
    if (this.readFailed) {
      this.logger.write(
        `warn [ConfigStore] Did not save the config, because the last read of ${this.cfgPath} failed`,
      );
      return;
    }

    // A crash before the rename leaves the previous config.json whole
    const newFile = `${this.cfgPath}.new`;
    try {
      await fs.mkdir(path.dirname(this.cfgPath), { recursive: true });
      // When the copy fails, the file stays as it is, and the next save tries both again
      if (this.repairCopy) await this.copyBeforeRepair(this.repairCopy);
      this.repairCopy = null;
      await this.files.writeFile(newFile, contents);
      await renameWithRetry(this.files, this.wait, newFile, this.cfgPath);
    } catch (err) {
      this.logger.write(
        `error [ConfigStore] Failed to save the config: ${errorMessage(err)}`,
      );
    }
  }
}
