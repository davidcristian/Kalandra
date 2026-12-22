import { type BrowserWindow, type Rectangle, screen } from "electron";
import type { Logger } from "../RemoteLogger";
import type { GameWindow } from "./GameWindow";

// Converting between pixels and DIPs at a scale such as 175% rounds each edge outward
const ROUNDING_DIPS = 2;
const SETTLE_MS = 100;

/**
 * Keeps the overlay window over the game window on Windows. `electron-overlay-window` places it only when the game
 * window attaches, moves or resizes, but a display scale change or a drag of its edge resizes the overlay alone.
 */
export class OverlayPlacement {
  private timer?: NodeJS.Timeout;

  constructor(
    private window: BrowserWindow,
    private logger: Logger,
    private poeWindow: GameWindow,
  ) {
    if (process.platform !== "win32") return;
    screen.on("display-metrics-changed", this.checkSoon);
    window.on("resize", this.checkSoon);
    window.on("move", this.checkSoon);
  }

  /** Moves the overlay back over the game window when it is somewhere else or has another size. */
  coverGame = () => {
    if (process.platform !== "win32") return;
    const game = this.poeWindow.bounds;
    if (game.width === 0 || game.height === 0) return;

    const found = this.window.getBounds();
    if (isSamePlace(found, this.gameInDips())) return;

    this.window.setBounds(this.gameInDips());
    // The first call can move the overlay to a display with another scale, which changes the game's bounds in DIPs
    this.window.setBounds(this.gameInDips());
    this.logger.write(
      `warn [Overlay] Moved the overlay from ${rectText(found)} to ${rectText(this.window.getBounds())} DIPs, over the game window at ${rectText(game)} pixels, display scale ${screen.getDisplayMatching(this.window.getBounds()).scaleFactor}`,
    );
  };

  // The library's own placement and a drag send several events, so the check waits for the last one
  private checkSoon = () => {
    clearTimeout(this.timer);
    this.timer = setTimeout(this.coverGame, SETTLE_MS);
  };

  private gameInDips(): Rectangle {
    return screen.screenToDipRect(this.window, this.poeWindow.bounds);
  }
}

function isSamePlace(a: Rectangle, b: Rectangle): boolean {
  return (["x", "y", "width", "height"] as const).every(
    (side) => Math.abs(a[side] - b[side]) <= ROUNDING_DIPS,
  );
}

function rectText({ x, y, width, height }: Rectangle): string {
  return `${width} x ${height} at ${x}, ${y}`;
}
