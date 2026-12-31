import path from "path";
import { app, BrowserWindow } from "electron";
import { SETTINGS_HASH, SETUP_HASH } from "../../../ipc/settings-window";
import { type Logger, logRejection } from "../RemoteLogger";
import type { RunKey } from "../run-key";
import type { ServerEvents } from "../server";
import { loadOwnPage } from "./own-page";
import { keepOnOwnPage, openWebLink } from "./page-links";

/** The settings in a window of their own, which works without the game. */
export class SettingsWindow {
  private window?: BrowserWindow;
  /** The address of the app's page, once the server listens. */
  pageUrl?: string;
  /** Called each time the open settings window gains focus. */
  onFocus?: () => unknown;

  constructor(
    server: Pick<ServerEvents, "onEventAnyClient">,
    private readonly logger: Logger,
    private readonly runKey: Pick<RunKey, "giveTo">,
    private readonly showImmediately = false,
  ) {
    // Electron quits when the last window closes, which is this one with --no-overlay
    app.on("window-all-closed", () => undefined);
    server.onEventAnyClient("CLIENT->MAIN::user-action", ({ action }) => {
      if (action === "open-setup") this.open(SETUP_HASH);
    });
  }

  /** Opens the window at a page, or brings the open one to the front as it is. */
  open(hash = SETTINGS_HASH) {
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
      // Wayland can skip ready-to-show for unmapped windows when GPU acceleration is off
      show: this.showImmediately,
      backgroundColor: "#1a202c",
      webPreferences: { spellcheck: false },
    });
    this.window = window;
    // The default menu has keys that reload and close the page
    window.removeMenu();
    if (!this.showImmediately) {
      window.once("ready-to-show", () => {
        window.show();
      });
    }
    window.on("focus", () => {
      this.onFocus?.();
    });
    window.on("closed", () => {
      this.window = undefined;
    });
    keepOnOwnPage(window.webContents, this.logger, "Settings");
    window.webContents.setWindowOpenHandler(({ url }) => {
      openWebLink(url, this.logger, "Settings");
      return { action: "deny" };
    });
    loadOwnPage(window, this.runKey, `${this.pageUrl}${hash}`).catch(
      logRejection(this.logger, "Settings", "load the page"),
    );
  }
}
