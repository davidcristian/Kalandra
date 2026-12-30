import { type BrowserWindow, type Rectangle, screen } from "electron";
import type { Logger } from "../RemoteLogger";
import type { GameWindow } from "./GameWindow";
import { toDips } from "./screen-units";

// Converting between pixels and DIPs at a scale such as 175% rounds each edge outward
const ROUNDING_DIPS = 2;
const SETTLE_MS = 100;
/** The corrections in a row, without a new reason, after which something else keeps moving the overlay. */
const MAX_CORRECTIONS = 3;

/**
 * Keeps the overlay window over the game window on Windows and Linux. `electron-overlay-window` places it only when the
 * game window attaches, moves or resizes, but a display scale change on Windows resizes the overlay alone. On Linux the
 * library gives Electron the pixels of the game as DIPs, which is too large at any scale but 1.
 */
export class OverlayPlacement {
  private timer?: NodeJS.Timeout;
  private corrections = 0;
  private correctedFor = "";
  private loggedFailure = "";

  constructor(
    private window: BrowserWindow,
    private logger: Logger,
    private poeWindow: GameWindow,
  ) {
    if (!hasCheck()) return;
    screen.on("display-metrics-changed", () => {
      this.corrections = 0;
      this.checkSoon();
    });
    window.on("resize", this.checkSoon);
    window.on("move", this.checkSoon);
  }

  /** Moves the overlay back over the game window when it is somewhere else or has another size. */
  coverGame() {
    if (!hasCheck()) return;
    this.corrections = 0;
    this.check();
  }

  // setBounds() sends the events that start the next check, so the corrections without a new reason are limited
  private check = () => {
    const game = this.poeWindow.bounds;
    if (!isOnScreen(game)) return;
    // The library is right here, and a window manager can have its own reason to place the overlay elsewhere
    if (process.platform === "linux" && isSamePlace(game, this.gameInDips())) {
      return;
    }

    const found = this.window.getBounds();
    if (isSamePlace(found, this.gameInDips())) {
      this.corrections = 0;
      return;
    }
    if (this.correctedFor !== rectText(game)) this.corrections = 0;
    if (this.corrections >= MAX_CORRECTIONS) return;
    this.correctedFor = rectText(game);

    this.window.setBounds(this.gameInDips());
    // The first call can move the overlay to a display with another scale, which changes the game's bounds in DIPs
    this.window.setBounds(this.gameInDips());
    const placed = this.window.getBounds();
    const target = `the game window at ${rectText(game)} pixels, display scale ${screen.getDisplayMatching(placed).scaleFactor}`;
    if (isSamePlace(placed, this.gameInDips())) {
      this.corrections++;
      this.loggedFailure = "";
      this.logger.write(
        `warn [Overlay] Moved the overlay from ${rectText(found)} to ${rectText(placed)} DIPs, over ${target}`,
      );
      return;
    }

    this.corrections = MAX_CORRECTIONS;
    const failure = `warn [Overlay] Cannot move the overlay over ${target}: it stays ${rectText(placed)} DIPs`;
    if (failure !== this.loggedFailure) this.logger.write(failure);
    this.loggedFailure = failure;
  };

  // The library's own placement and a drag send several events, so the check waits for the last one
  private checkSoon = () => {
    clearTimeout(this.timer);
    this.timer = setTimeout(this.check, SETTLE_MS);
  };

  private gameInDips(): Rectangle {
    return toDips(this.window, this.poeWindow.bounds);
  }
}

/** Returns whether this system has the check. On macOS the library's bounds have other units. */
function hasCheck(): boolean {
  return process.platform === "win32" || process.platform === "linux";
}

/** Returns whether a window is on a display: Windows gives a minimized one no size and the place -32000, -32000. */
function isOnScreen(pixels: Rectangle): boolean {
  if (pixels.width === 0 || pixels.height === 0) return false;
  const window = toDips(null, pixels);
  const display = screen.getDisplayMatching(window).bounds;
  return (
    window.x < display.x + display.width &&
    window.x + window.width > display.x &&
    window.y < display.y + display.height &&
    window.y + window.height > display.y
  );
}

function isSamePlace(a: Rectangle, b: Rectangle): boolean {
  return (["x", "y", "width", "height"] as const).every(
    (side) => Math.abs(a[side] - b[side]) <= ROUNDING_DIPS,
  );
}

function rectText({ x, y, width, height }: Rectangle): string {
  return `${width} x ${height} at ${x}, ${y}`;
}
