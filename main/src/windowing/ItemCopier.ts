import { screen } from "electron";
import type { ServerEvents } from "../server";

/** The time the game gets to see the cursor over the item, once it has the focus. */
export const HOVER_MS = 100;

/** The overlay window, as far as this file uses it. */
interface Overlay {
  focusGameFor: (action: string) => boolean;
  assertOverlayActive: () => void;
}

/**
 * Copies the item under the cursor for each item that the user clicks in the overlay, one copy per click. The overlay
 * has the focus before and after the copy, so the game never gets the click.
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
  ) {
    this.server.onEventAnyClient("OVERLAY->MAIN::copy-item", ({ id }) => {
      this.last = this.last.then(async () => {
        await this.copy(id);
      });
    });
  }

  private async copy(id: string) {
    let text: string | null = null;
    let cursor = screen.getCursorScreenPoint();
    if (this.overlay.focusGameFor("the copy of an item")) {
      await new Promise((resolve) => setTimeout(resolve, HOVER_MS));
      cursor = screen.getCursorScreenPoint();
      text = await this.copyItemText();
    }
    this.overlay.assertOverlayActive();
    this.server.sendEventTo("broadcast", {
      name: "MAIN->OVERLAY::item-copied",
      payload: { id, text, x: cursor.x, y: cursor.y },
    });
  }
}
