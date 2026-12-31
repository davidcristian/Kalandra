import { screen, type Point } from "electron";
import type { CursorArea } from "../../../ipc/screen-reading";
import { type Logger, logRejection } from "../RemoteLogger";
import type { ServerEvents } from "../server";

/** The time the game gets to see the cursor over the item, once it has the focus. */
export const HOVER_MS = 100;
/** How often the place of the cursor is read during a copy. */
const LOOK_MS = 5;
/** The first of two moves ends this far from the item's middle, so that the game sees the mouse move on it. */
const NUDGE_PX = 4;

/** What a copy gives the page. */
interface Copied {
  text: string | null;
  area: CursorArea;
}

/** Sent after an error. The area is the corner of the screen, where no item is, so the page shows the copy as failed. */
const FAILED_COPY: Copied = {
  text: null,
  area: { left: 0, top: 0, right: 0, bottom: 0 },
};

/** Follows the cursor during `copy`, and returns its text with the area the cursor was in. */
async function followCursor(
  copy: () => Promise<string | null>,
): Promise<Copied> {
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
  try {
    const text = await copy();
    look();
    return { text, area };
  } finally {
    clearInterval(timer);
  }
}

/** The overlay window, as far as this file uses it. */
interface Overlay {
  focusGameFor: (action: string) => boolean;
  assertOverlayActive: () => void;
}

/** Moves the mouse, as far as this file uses it. */
interface Mouse {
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
    private readonly logger: Pick<Logger, "write">,
  ) {
    this.server.onEventAnyClient("OVERLAY->MAIN::copy-item", ({ id, at }) => {
      this.last = this.last.then(async () => {
        const copied = await this.copy(at).catch((error: unknown) => {
          logRejection(this.logger, "ItemCopier", "copy an item")(error);
          return FAILED_COPY;
        });
        this.server.sendEventTo("broadcast", {
          name: "MAIN->OVERLAY::item-copied",
          payload: { id, ...copied },
        });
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

  private async copy(at: Point | null): Promise<Copied> {
    try {
      const hasFocus = this.overlay.focusGameFor("the copy of an item");
      const isOnItem = hasFocus && (at === null || (await this.point(at)));
      return await followCursor(async () => {
        if (!isOnItem) return null;
        await new Promise((resolve) => setTimeout(resolve, HOVER_MS));
        return await this.copyItemText();
      });
    } finally {
      this.overlay.assertOverlayActive();
    }
  }
}
