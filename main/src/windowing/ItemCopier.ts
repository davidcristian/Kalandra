import { screen, type Point } from "electron";
import type { CursorArea } from "../../../ipc/screen-reading";
import type { ServerEvents } from "../server";

/** The time the game gets to see the cursor over the item, once it has the focus. */
export const HOVER_MS = 100;
/** How often the place of the cursor is read during a copy. */
const LOOK_MS = 5;
/** The first of two moves ends this far from the item's middle, so that the game sees the mouse move on it. */
const NUDGE_PX = 4;

/** Follows the cursor until `end()`, which returns the area it was in. */
function followCursor() {
  const { x, y } = screen.getCursorScreenPoint();
  const area: CursorArea = { left: x, top: y, right: x, bottom: y };
  const look = () => {
    const { x, y } = screen.getCursorScreenPoint();
    area.left = Math.min(area.left, x);
    area.top = Math.min(area.top, y);
    area.right = Math.max(area.right, x);
    area.bottom = Math.max(area.bottom, y);
  };
  const timer = setInterval(look, LOOK_MS);
  return {
    end: () => {
      clearInterval(timer);
      look();
      return area;
    },
  };
}

/** The overlay window, as far as this file uses it. */
interface Overlay {
  focusGameFor: (action: string) => boolean;
  assertOverlayActive: () => void;
}

/** Moves the mouse, as far as this file uses it. */
interface Mouse {
  prepare: () => void;
  move: (place: Point) => Promise<boolean>;
}

/**
 * Copies the item under the cursor for each item that the user clicks in the overlay, one copy per click. The overlay
 * has the focus before and after the copy, so the game never gets the click. For a press of a controller it first puts the
 * mouse on the item, which the game takes beside the controller. The page gets the area the cursor was in with the text, which is that of another item when the cursor left the clicked one.
 */
export class ItemCopier {
  private last: Promise<void> = Promise.resolve();

  constructor(
    private readonly server: Pick<
      ServerEvents,
      "onEventAnyClient" | "sendEventTo"
    >,
    private readonly overlay: Overlay,
    /** Presses the copy keys and returns the text, or null for none, whose reason it logs. */
    private readonly copyItemText: () => Promise<string | null>,
    private readonly mouse: Mouse,
  ) {
    this.server.onEventAnyClient(
      "OVERLAY->MAIN::focus-overlay",
      ({ byController }) => {
        if (byController) this.mouse.prepare();
      },
    );
    this.server.onEventAnyClient("OVERLAY->MAIN::copy-item", ({ id, at }) => {
      this.last = this.last.then(async () => {
        await this.copy(id, at);
      });
    });
  }

  /** Puts the mouse on an item while the game has the focus, since the game ignores a move before that. */
  private async point({ x, y }: Point): Promise<boolean> {
    return (
      (await this.mouse.move({ x: x - NUDGE_PX, y: y - NUDGE_PX })) &&
      (await this.mouse.move({ x, y }))
    );
  }

  private async copy(id: string, at: Point | null) {
    let text: string | null = null;
    const hasFocus = this.overlay.focusGameFor("the copy of an item");
    const isOnItem = hasFocus && (at === null || (await this.point(at)));
    const cursor = followCursor();
    if (isOnItem) {
      await new Promise((resolve) => setTimeout(resolve, HOVER_MS));
      text = await this.copyItemText();
    }
    const area = cursor.end();
    this.overlay.assertOverlayActive();
    this.server.sendEventTo("broadcast", {
      name: "MAIN->OVERLAY::item-copied",
      payload: { id, text, area },
    });
  }
}
