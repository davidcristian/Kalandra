import {
  MODE_BUTTON,
  OPEN_BUTTON,
  READ_EXCHANGE_TARGET,
  READ_SCREEN_TARGET,
} from "../../../ipc/screen-reading";
import type { Logger } from "../RemoteLogger";
import type { GameWindow } from "./GameWindow";
import type { ClickResult } from "./ReadingInput";

/** The frame of a page, by the two numbers Electron gives each frame. */
export interface PageFrame {
  processId: number;
  routingId: number;
}

/** The fields of Electron's display media request that `GameCapture` reads. */
export interface CaptureRequest {
  frame: PageFrame | null;
  videoRequested: boolean;
  audioRequested: boolean;
}

/** A window that `desktopCapturer.getSources()` lists. */
export interface WindowSource {
  id: string;
  name: string;
}

export type CaptureAnswer = (streams: { video: WindowSource } | null) => void;

/** The part of Electron's `desktopCapturer` that lists the windows. */
export interface WindowLister {
  getSources: (options: {
    types: Array<"window">;
    thumbnailSize: { width: number; height: number };
  }) => Promise<WindowSource[]>;
}

/** Returns whether `frame` is the main frame of the overlay page. */
export function isSameFrame(
  frame: PageFrame | null,
  page: PageFrame | undefined,
): boolean {
  return (
    frame !== null &&
    page !== undefined &&
    frame.processId === page.processId &&
    frame.routingId === page.routingId
  );
}

/** The targets of the hotkeys that read the game window. */
const READING_TARGETS = [READ_SCREEN_TARGET, READ_EXCHANGE_TARGET];

/** How long after a key press the page can ask for its capture. */
export const PRESS_MS = 5000;
/** Below this time after the last event, another one is the key held down: Windows repeats it after at most a second. */
export const REPEAT_MS = 1100;

/**
 * Handles the page's requests to capture the game window, and grants one for each press of a hotkey, on Windows and
 * while a setting that captures is on. The game's rules allow one reading of the screen per key press.
 */
export class GameCapture {
  private enabled = false;
  private lastLine: string | null = null;
  private pressedAt = -Infinity;
  private isGranted = true;

  constructor(
    private readonly logger: Pick<Logger, "write">,
    private readonly overlay: { readonly pageFrame: PageFrame | undefined },
    private readonly gameWindow: Pick<GameWindow, "title">,
    private readonly windows: WindowLister,
  ) {}

  update(enabled: boolean): void {
    this.enabled = enabled;
  }

  /** Allows one capture for a press of the hotkey, and returns false for the repeats of a key held down. */
  allowOnce(): boolean {
    const now = performance.now();
    const isRepeat = now - this.pressedAt < REPEAT_MS;
    this.pressedAt = now;
    if (isRepeat) return false;
    this.isGranted = false;
    return true;
  }

  /** Returns whether a hotkey runs, by its `trigger-event` target. One that reads the window allows one capture. */
  readonly takeTrigger = (target: string): boolean =>
    !READING_TARGETS.includes(target) || this.allowOnce();

  /** Allows one capture for a click on a button that reads the window, which counts as a press of the hotkey. */
  readonly takeClick = (id: string): ClickResult => {
    const canRead = [OPEN_BUTTON, MODE_BUTTON].includes(id) && this.allowOnce();
    // The buttons of the marks right after the hotkey use the picture of the hotkey
    return { isAllowed: id !== OPEN_BUTTON || canRead, canRead };
  };

  handleRequest = (request: CaptureRequest, answer: CaptureAnswer): void => {
    const reason = this.denialReason(request);
    if (reason) {
      this.log(`warn [GameCapture] Denied a capture: ${reason}`);
      answer(null);
      return;
    }
    this.isGranted = true;
    const title = this.gameWindow.title;
    // A thumbnail size of 0 lists the windows without capturing each of them
    this.windows
      .getSources({ types: ["window"], thumbnailSize: { width: 0, height: 0 } })
      .then((windows) => {
        const game = windows.find((source) => source.name === title);
        if (!game) {
          this.log(`warn [GameCapture] Found no window named "${title}"`);
          answer(null);
          return;
        }
        this.log(`info [GameCapture] Captures the window "${title}"`);
        answer({ video: game });
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.log(`error [GameCapture] Cannot list the windows: ${message}`);
        answer(null);
      });
  };

  private denialReason(request: CaptureRequest): string | null {
    if (process.platform !== "win32") {
      return "only Windows captures the game window";
    }
    if (!this.enabled) return "no setting that captures is on";
    if (!isSameFrame(request.frame, this.overlay.pageFrame)) {
      return "the request is not from the overlay page";
    }
    if (request.audioRequested || !request.videoRequested) {
      return "the request must ask for video alone";
    }
    if (this.isGranted || performance.now() - this.pressedAt > PRESS_MS) {
      return "no key press allows it";
    }
    return null;
  }

  // Each key press starts a new capture, so a line repeats only after another one
  private log(line: string): void {
    if (line === this.lastLine) return;
    this.lastLine = line;
    this.logger.write(line);
  }
}
