import { screen, type Point } from "electron";
import type { Logger } from "../RemoteLogger";
import { startLineProgram } from "./line-program";
import { powerShellPath } from "./TextReader";

/** The longest wait for an answer. The first one waits for the start of PowerShell, about 500 ms. */
const TIMEOUT_MS = 3000;
/** How long PowerShell stays after the last use. */
export const IDLE_MS = 5 * 60_000;

/** Puts the mouse at the place of each line, `x y`, with the function that comes with Windows. */
export const MOVE_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $x, $y = $line.Split(' ')
  [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point ([int]$x), ([int]$y)
  [Console]::Out.WriteLine('done')
}
`;

/**
 * Returns a place in the pixels of a program that does not scale, such as PowerShell: Windows gives it the real corner of
 * each screen, and scales the distance from there.
 */
function unscaled(place: Point): Point {
  const { bounds } = screen.getDisplayNearestPoint(place);
  const corner = screen.dipToScreenPoint({ x: bounds.x, y: bounds.y });
  return {
    x: Math.round(corner.x + place.x - bounds.x),
    y: Math.round(corner.y + place.y - bounds.y),
  };
}

/** Puts the mouse on an item that the user selected with a controller, on Windows. */
export class CursorMover {
  private shell: ReturnType<typeof startLineProgram> | null = null;
  private idle?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly logger: Pick<Logger, "write">,
    private readonly start: typeof startLineProgram = startLineProgram,
  ) {}

  /** Starts PowerShell, so that the first move does not wait for it. */
  readonly prepare = (): void => {
    if (process.platform === "win32") this.runningShell();
  };

  /** Moves the mouse, and returns whether it did. */
  readonly move = async (place: Point): Promise<boolean> => {
    if (process.platform !== "win32") return false;
    const { x, y } = unscaled(place);
    try {
      await this.runningShell().ask(`${x} ${y}`, TIMEOUT_MS);
      return true;
    } catch {
      this.shell = null;
      this.logger.write(
        "warn [CursorMover] Cannot move the mouse: PowerShell failed or timed out",
      );
      return false;
    }
  };

  private runningShell() {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => {
      this.shell?.stop();
      this.shell = null;
    }, IDLE_MS);
    if (this.shell === null || this.shell.ended) {
      this.shell = this.start(powerShellPath(process.env.SystemRoot), [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        MOVE_SCRIPT,
      ]);
    }
    return this.shell;
  }
}
