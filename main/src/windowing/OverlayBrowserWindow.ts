import { BrowserWindow } from "electron";
import { OverlayController } from "electron-overlay-window";

/**
 * The overlay's window. On Windows `hide()` makes it transparent and leaves it open, since Windows animates each
 * window that it shows for about 200 ms.
 */
export class OverlayBrowserWindow extends BrowserWindow {
  private isTransparent = false;

  constructor(options: Electron.BrowserWindowConstructorOptions) {
    super(options);
    OverlayController.events.on("detach", () => {
      this.hideFully();
    });
    // Alt + Tab lists the transparent window, so choosing it there opens the game
    this.on("focus", () => {
      if (this.isTransparent) OverlayController.focusTarget();
    });
  }

  hide() {
    if (process.platform !== "win32") {
      super.hide();
    } else if (this.isVisible()) {
      this.isTransparent = true;
      super.setIgnoreMouseEvents(true);
      this.setOpacity(0);
    }
  }

  /** Hides the window itself, so that Windows draws and lists nothing. */
  hideFully() {
    super.hide();
  }

  showInactive() {
    if (this.isTransparent) {
      this.isTransparent = false;
      this.setOpacity(1);
    }
    if (!super.isVisible()) super.showInactive();
  }

  isVisible() {
    return super.isVisible() && !this.isTransparent;
  }

  setIgnoreMouseEvents(
    ignore: boolean,
    options?: Electron.IgnoreMouseEventsOptions,
  ) {
    super.setIgnoreMouseEvents(ignore || this.isTransparent, options);
  }
}
