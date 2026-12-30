import { screen, type Point } from "electron";
import type { Logger } from "../RemoteLogger";
import { openUser32, type User32 } from "./user32";

/** Puts the mouse on an item that the user selected with a controller, on Windows. */
export class CursorMover {
  constructor(
    private readonly logger: Pick<Logger, "write">,
    private readonly open: () => Promise<
      Pick<User32, "setCursorPos">
    > = openUser32,
  ) {}

  /** Moves the mouse, and returns whether it did. */
  readonly move = async (place: Point): Promise<boolean> => {
    if (process.platform !== "win32") return false;
    try {
      const { x, y } = screen.dipToScreenPoint(place);
      const { setCursorPos } = await this.open();
      if (setCursorPos(Math.round(x), Math.round(y))) return true;
      throw new Error("Windows did not move it");
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.write(`warn [CursorMover] Cannot move the mouse: ${reason}`);
      return false;
    }
  };
}
