import { release } from "node:os";
import { BrowserWindow } from "electron";
import { electronOverlayHost, type OverlayHost } from "./overlay-host";

/** Windows 11 reports the version 10.0 too, with a build number from here on. */
const WINDOWS_11_BUILD = 22000;

/**
 * Returns whether the overlay can turn transparent and back. On Windows 10 a user's overlay kept its last picture after
 * that, and no hotkey showed it again.
 */
function canTurnTransparent(): boolean {
  const build = Number(release().split(".")[2]);
  return process.platform === "win32" && build >= WINDOWS_11_BUILD;
}

/**
 * The overlay's window. While the user is in another program, it stays open and lets clicks through: transparent on
 * Windows 11, which animates each window that it shows for about 200 ms, or as it was with `staysVisible`.
 */
export class OverlayBrowserWindow extends BrowserWindow {
  staysVisible = false;
  /** Whether `hide()` left the window open. */
  private isAway = false;

  constructor(
    options: Electron.BrowserWindowConstructorOptions,
    host: OverlayHost = electronOverlayHost(),
  ) {
    super(options);
    host.events.on("detach", () => {
      this.hideFully();
    });
    // Alt + Tab lists the open window, so choosing it there opens the game
    this.on("focus", () => {
      if (this.isAway) host.focusTarget();
    });
  }

  hide() {
    if (!this.staysVisible && !canTurnTransparent()) {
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
      if (canTurnTransparent()) this.setOpacity(1);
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
