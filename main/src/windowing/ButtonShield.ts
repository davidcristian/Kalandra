import { BrowserWindow, type Rectangle } from "electron";
import { type Logger, logRejection } from "../RemoteLogger";
import type { ClickShield } from "./ReadingInput";

/**
 * Covers each button of the overlay with a window that never takes the focus. The overlay lets every click through to
 * the game while the game is active, so without this a click on a button would also be one in the game.
 */
export class ButtonShield implements ClickShield {
  private readonly windows: BrowserWindow[] = [];

  constructor(private readonly logger: Logger) {}

  cover = (areas: Rectangle[]): void => {
    // Only Windows reads the game window, so only there are buttons
    if (process.platform !== "win32") return;
    while (this.windows.length < areas.length) this.windows.push(this.create());
    this.windows.forEach((window, i) => {
      if (i >= areas.length) {
        window.hide();
        return;
      }
      window.setBounds(areas[i]);
      if (window.isVisible()) return;
      window.showInactive();
      window.setAlwaysOnTop(true, "screen-saver");
    });
  };

  private create(): BrowserWindow {
    const window = new BrowserWindow({
      show: false,
      frame: false,
      transparent: true,
      focusable: false,
      resizable: false,
      skipTaskbar: true,
      hasShadow: false,
      thickFrame: false,
    });
    window
      .loadURL("about:blank")
      .catch(logRejection(this.logger, "ButtonShield", "load its page"));
    return window;
  }
}
