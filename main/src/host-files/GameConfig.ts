import fs from "fs/promises";
import path from "path";
import ini from "ini";
import { app } from "electron";
import { hotkeyToString, CodeToKey } from "../../../ipc/KeyToCode";
import { guessFileLocation } from "./utils";
import type { Logger } from "../RemoteLogger";

/** Returns the default paths of the game's config file on a platform. The macOS one is that of the native client. */
export function defaultConfigFiles(platform: NodeJS.Platform): string[] {
  if (platform === "win32") {
    return [
      path.join(
        app.getPath("documents"),
        "My Games\\Path of Exile 2\\poe2_production_Config.ini",
      ),
    ];
  }
  if (platform === "linux") {
    return [
      path.join(
        app.getPath("documents"),
        "My Games/Path of Exile 2/poe2_production_Config.ini",
      ),
      path.join(
        app.getPath("home"),
        ".local/share/Steam/steamapps/compatdata/2694490/pfx/drive_c/users/steamuser/Documents/My Games/Path of Exile 2/poe2_production_Config.ini",
      ),
    ];
  }
  if (platform === "darwin") {
    return [
      path.join(
        app.getPath("appData"),
        "Path of Exile 2/Preferences/poe2_production_Config.ini",
      ),
    ];
  }
  return [];
}

export class GameConfig {
  private _wantedPath: string | null = null;
  private _actualPath: string | null = null;
  private _showModsKey: string | null = null;

  get showModsKey() {
    return this._showModsKey ?? "Alt";
  }

  constructor(
    private logger: Logger,
    private possiblePaths: readonly string[] = defaultConfigFiles(
      process.platform,
    ),
  ) {}

  async readConfig(filePath: string) {
    // A read that failed runs again, so a file the game writes after Kalandra starts is read
    if (this._wantedPath === filePath && this._actualPath !== null) return;
    this._wantedPath = filePath;
    this._actualPath = null;

    if (!filePath.length) {
      const guessedPath = await guessFileLocation(
        this.possiblePaths,
        (message) => {
          this.logger.write(
            `warn [GameConfig] Cannot read a default game configuration file: ${message}`,
          );
        },
      );
      if (guessedPath != null) {
        filePath = guessedPath;
      } else if (guessedPath === null) {
        this.logger.write(
          `error [GameConfig] Found more than one game configuration file, enter one in settings: ${this.possiblePaths.join(", ")}`,
        );
        return;
      } else {
        this.logger.write(
          "error [GameConfig] Failed to find game configuration file in the default location.",
        );
        return;
      }
    }

    try {
      let contents = await fs.readFile(filePath, {
        encoding: "utf-8",
        flag: "r",
      });
      contents = contents.trimStart(); // remove BOM
      const parsed = ini.parse(contents);

      this._showModsKey = this.parseConfigHotkey(
        parsed.ACTION_KEYS?.show_advanced_item_descriptions,
      );

      this._actualPath = filePath;
    } catch (err) {
      this.logger.write(
        `error [GameConfig] Failed to read game configuration file: ${(err as Error).message}`,
      );
    }
  }

  private parseConfigHotkey(cfgKey?: string): string | null {
    if (!cfgKey) return null;

    const [keyMain, keyMod] = cfgKey.split(" ");

    let key1: string;
    if (CodeToKey[keyMain]) {
      key1 = CodeToKey[keyMain];
    } else {
      this.logger.write(`error [GameConfig] Failed to read key: ${cfgKey}.`);
      return null;
    }

    let key2: string | undefined;
    if (keyMod) {
      if (keyMod === "1") {
        key2 = "Shift";
      } else if (keyMod === "2") {
        key2 = "Ctrl";
      } else if (keyMod === "3") {
        key2 = "Alt";
      } else {
        this.logger.write(
          `error [GameConfig] Failed to read modifier key: ${cfgKey}.`,
        );
        return null;
      }
    }

    return hotkeyToString(
      [key1],
      key2 === "Ctrl",
      key2 === "Shift",
      key2 === "Alt",
    );
  }
}
