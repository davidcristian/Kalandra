import { OverlayController } from "electron-overlay-window";
import { uIOhook, UiohookKey } from "uiohook-napi";
import type { Logger } from "../RemoteLogger";

/** How long after a try the game can still lose the focus. The library looks every 83 ms. */
export const CHECK_MS = 150;
const TRIES = 5;

/** Gives the overlay window the focus, and tries again while the game keeps it. */
export class OverlayFocus {
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly logger: Pick<Logger, "write">,
    /** Returns whether the overlay is still to have the focus. */
    private readonly isWanted: () => boolean,
  ) {}

  take(): void {
    this.attempt(1);
  }

  private attempt(count: number) {
    clearTimeout(this.timer);
    // Windows can refuse the focus to a program without input of its own, such as after a press of a controller. No
    // program reacts to the release of a key that is not down
    if (process.platform === "win32") uIOhook.keyToggle(UiohookKey.F24, "up");
    OverlayController.activateOverlay();
    this.timer = setTimeout(() => {
      if (!this.isWanted() || !OverlayController.targetHasFocus) return;
      if (count < TRIES) {
        this.attempt(count + 1);
      } else {
        this.logger.write(
          "warn [Overlay] The game kept the focus when the overlay opened",
        );
      }
    }, CHECK_MS);
  }
}
