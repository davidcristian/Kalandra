import { BrowserWindow } from "electron";
import { OverlayController } from "electron-overlay-window";

/**
 * The overlay's window. While the user is in another program, it stays open and lets clicks through: transparent on
 * Windows, which animates each window that it shows for about 200 ms, or as it was with `staysVisible`.
 */
export class OverlayBrowserWindow extends BrowserWindow {
  staysVisible = false;
  /** Whether `hide()` left the window open. */
  private isAway = false;

  constructor(options: Electron.BrowserWindowConstructorOptions) {
    super(options);
    OverlayController.events.on("detach", () => {
      this.hideFully();
    });
    // Alt + Tab lists the open window, so choosing it there opens the game
    this.on("focus", () => {
      if (this.isAway) OverlayController.focusTarget();
    });
  }

  hide() {
    if (process.platform !== "win32" && !this.staysVisible) {
      super.hide();
    } else if (this.isVisible()) {
      this.isAway = true;
      super.setIgnoreMouseEvents(true);
      if (!this.staysVisible) this.setOpacity(0);
    }
  }

  /** Hides the window itself, so that Windows draws and lists nothing. */
  hideFully() {
    super.hide();
  }

  showInactive() {
    if (this.isAway) {
      this.isAway = false;
      this.setOpacity(1);
    }
    if (!super.isVisible()) super.showInactive();
  }

  /** Returns false while the user is in another program, so that the return to the game calls `showInactive()`. */
  isVisible() {
    return super.isVisible() && !this.isAway;
  }

  setIgnoreMouseEvents(
    ignore: boolean,
    options?: Electron.IgnoreMouseEventsOptions,
  ) {
    super.setIgnoreMouseEvents(ignore || this.isAway, options);
  }
}
