import { uIOhook, UiohookKey } from "uiohook-napi";
import type { Logger } from "../RemoteLogger";
import { electronOverlayHost, type OverlayHost } from "./overlay-host";

/** How long after a try the game can still lose the focus. The library looks every 83 ms. */
export const CHECK_MS = 150;
const TRIES = 5;
/** The game keeps the focus when it gets it again this soon, so that the two never take it from each other in turns. */
export const TAKE_BACK_GAP_MS = 1000;

/** Gives the overlay window the focus, and tries again while the game keeps it. */
export class OverlayFocus {
  private timer?: ReturnType<typeof setTimeout>;
  private tookBackAt = -Infinity;

  constructor(
    private readonly logger: Pick<Logger, "write">,
    /** Returns whether the overlay is still to have the focus. */
    private readonly isWanted: () => boolean,
    private readonly host: OverlayHost = electronOverlayHost(),
  ) {}

  take(): void {
    this.attempt(1);
  }

  /** Takes the focus from a game that got it while the overlay was open, and returns false when the game keeps it. */
  takeBack(): boolean {
    const now = Date.now();
    if (now - this.tookBackAt < TAKE_BACK_GAP_MS) return false;
    this.tookBackAt = now;
    this.take();
    return true;
  }

  private attempt(count: number) {
    clearTimeout(this.timer);
    // Windows can refuse the focus to a program without input of its own, such as after a press of a controller. No
    // program reacts to the release of a key that is not down
    if (process.platform === "win32") uIOhook.keyToggle(UiohookKey.F24, "up");
    this.host.activateOverlay();
    this.timer = setTimeout(() => {
      if (!this.isWanted() || !this.host.targetHasFocus) return;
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
