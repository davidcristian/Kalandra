import { BrowserWindow, type Rectangle } from "electron";
import { type Logger, logRejection } from "../RemoteLogger";
import type { ClickShield } from "./ReadingInput";

/** Shows the hand over the whole window. Windows can let clicks through a pixel with no color at all. */
const PAGE = `data:text/html,${encodeURIComponent(
  '<body style="margin:0;height:100vh;cursor:pointer;background:rgb(0 0 0/1%)">',
)}`;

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
      .loadURL(PAGE)
      .catch(logRejection(this.logger, "ButtonShield", "load its page"));
    return window;
  }
}
