import { app } from "electron";
import { autoUpdater } from "electron-updater";
import type { ServerEvents } from "./server";
import type { Logger } from "./RemoteLogger";
import type { UpdateInfo } from "../../ipc/types";
import { deleteUpdateId, shareUpdateId } from "./update-id";

export class AppUpdater {
  private _info: UpdateInfo = { state: "initial" };
  private reportedError: unknown;

  public readonly noAutoUpdatesReason: Extract<
    UpdateInfo,
    { state: "update-available" }
  >["noDownloadReason"] = null;

  get info() {
    return this._info;
  }

  set info(info: UpdateInfo) {
    this._info = info;
    this.server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::updater-state",
      payload: info,
    });
  }

  constructor(
    private server: ServerEvents,
    private logger: Logger,
    platform: NodeJS.Platform = process.platform,
  ) {
    setInterval(
      () => {
        void this.check(); // check() logs a failed check
      },
      16 * 60 * 60 * 1000,
    );

    this.server.onEventAnyClient("CLIENT->MAIN::user-action", ({ action }) => {
      if (action === "check-for-update") {
        void this.check(); // check() logs a failed check
      } else if (action === "update-and-restart") {
        autoUpdater.quitAndInstall(false);
      }
    });

    // https://www.electron.build/configuration/nsis.html#portable
    // The macOS build has no zip file, which MacUpdater needs to download an update
    if (process.env.PORTABLE_EXECUTABLE_DIR || platform === "darwin") {
      this.noAutoUpdatesReason = "not-supported";
    } else if (process.argv.includes("--no-updates")) {
      this.noAutoUpdatesReason = "disabled-by-flag";
    }
    autoUpdater.autoDownload = this.noAutoUpdatesReason === null;

    autoUpdater.on("checking-for-update", () => {
      this.info = { state: "checking-for-update" };
    });
    autoUpdater.on("update-available", (info: { version: string }) => {
      this.info = {
        state: "update-available",
        version: info.version,
        noDownloadReason: this.noAutoUpdatesReason,
      };
    });
    autoUpdater.on("update-not-available", () => {
      this.info = { state: "update-not-available", checkedAt: Date.now() };
    });
    autoUpdater.on("error", this.reportFailure);
    autoUpdater.on("update-downloaded", (info: { version: string }) => {
      this.info = { state: "update-downloaded", version: info.version };
    });
    // on('download-progress') https://github.com/electron-userland/electron-builder/issues/2521

    shareUpdateId(autoUpdater);
    deleteUpdateId(app.getPath("userData")).catch((error: unknown) => {
      this.logger.write(
        `error [AppUpdater] Cannot delete the stored update number: ${String(error)}`,
      );
    });

    // After autoDownload is set above, so the first check follows --no-updates
    void this.check(); // check() logs a failed check
  }

  private check = async () => {
    try {
      await autoUpdater.checkForUpdates();
    } catch (error) {
      // electron-updater emits a failed check as an error event, then rejects with the same error
      if (error !== this.reportedError) this.reportFailure(error);
    }
  };

  private reportFailure = (error: unknown) => {
    this.reportedError = error;
    // electron-updater writes the response headers, which can hold cookies, after the first line
    const message = error instanceof Error ? error.message : String(error);
    const reason = message.split("\n")[0];
    this.logger.write(`error [AppUpdater] Update failed: ${reason}`);
    this.info = { state: "error", checkedAt: Date.now() };
  };
}
