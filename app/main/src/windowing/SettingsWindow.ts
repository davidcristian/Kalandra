import path from "path";
import { app, BrowserWindow } from "electron";
import { SETTINGS_HASH } from "../../../ipc/settings-window";
import { type Logger, logRejection } from "../RemoteLogger";
import type { RunKey } from "../run-key";
import { loadOwnPage } from "./own-page";
import { keepOnOwnPage, openWebLink } from "./page-links";

/** The settings in a window of their own, which works without the game. */
export class SettingsWindow {
  private window?: BrowserWindow;
  /** The address of the app's page, once the server listens. */
  pageUrl?: string;

  constructor(
    private readonly logger: Logger,
    private readonly runKey: Pick<RunKey, "giveTo">,
  ) {
    // Electron quits when the last window closes, which is this one with --no-overlay
    app.on("window-all-closed", () => undefined);
  }

  /** Opens the window, or brings the open one to the front. */
  open() {
    if (this.pageUrl === undefined) return;
    if (this.window) {
      if (this.window.isMinimized()) this.window.restore();
      this.window.show();
      return;
    }

    const window = new BrowserWindow({
      icon: path.join(__dirname, process.env.STATIC, "icon.png"),
      width: 800,
      height: 648,
      minWidth: 640,
      minHeight: 400,
      frame: false,
      show: false,
      backgroundColor: "#1a202c",
      webPreferences: { spellcheck: false },
    });
    this.window = window;
    // The default menu has keys that reload and close the page
    window.removeMenu();
    window.once("ready-to-show", () => {
      window.show();
    });
    window.on("closed", () => {
      this.window = undefined;
    });
    keepOnOwnPage(window.webContents, this.logger, "Settings");
    window.webContents.setWindowOpenHandler(({ url }) => {
      openWebLink(url, this.logger, "Settings");
      return { action: "deny" };
    });
    loadOwnPage(window, this.runKey, `${this.pageUrl}${SETTINGS_HASH}`).catch(
      logRejection(this.logger, "Settings", "load the page"),
    );
  }
}
