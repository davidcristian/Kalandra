import { screen } from "electron";
import type { ServerEvents } from "../server";

/** The time the game gets to see the cursor over the item, once it has the focus. */
export const HOVER_MS = 100;

/** The overlay window, as far as this file uses it. */
interface Overlay {
  focusGameFor: (action: string) => boolean;
  assertOverlayActive: () => void;
}

/** Keeps the mouse at its place, as far as this file uses it. */
interface Mouse {
  prepare: () => void;
  hold: () => Promise<void>;
  free: () => Promise<void>;
}

/**
 * Copies the item under the cursor for each item that the user clicks in the overlay, one copy per click. The overlay
 * has the focus before and after the copy, so the game never gets the click. The mouse stays at its place meanwhile, and
 * a text is dropped when it moved anyway, since it can be that of another item.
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
      this.mouse.prepare,
    );
    this.server.onEventAnyClient("OVERLAY->MAIN::copy-item", ({ id }) => {
      this.last = this.last.then(async () => {
        await this.copy(id);
      });
    });
  }

  private async copy(id: string) {
    let text: string | null = null;
    await this.mouse.hold();
    const cursor = screen.getCursorScreenPoint();
    if (this.overlay.focusGameFor("the copy of an item")) {
      await new Promise((resolve) => setTimeout(resolve, HOVER_MS));
      text = await this.copyItemText();
      const { x, y } = screen.getCursorScreenPoint();
      if (x !== cursor.x || y !== cursor.y) text = null;
    }
    this.overlay.assertOverlayActive();
    // After the focus, so that the game does not see the mouse go to its new place
    await this.mouse.free();
    this.server.sendEventTo("broadcast", {
      name: "MAIN->OVERLAY::item-copied",
      payload: { id, text, x: cursor.x, y: cursor.y },
    });
  }
}
