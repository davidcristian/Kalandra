import { createGlobalState } from "@vueuse/core";
import { shallowRef, watch } from "vue";
import type { CursorArea } from "@ipc/screen-reading";
import { Host } from "@/web/background/IPC";
import { usePoeninja } from "@/web/background/Prices";
import { canCapture } from "@/web/screen-reading/can-capture";
import { cursorElement } from "@/web/controller/cursor";
import {
  endCopy,
  isCopying,
  pricesUse,
  startCopy,
} from "@/web/controller/prices-use";
import { itemRect } from "./highlight-marks";
import { CLOSE_BUTTON, itemId, MODE_BUTTON } from "./pricing-mode";
import { createRitualClicks } from "./ritual-clicks";
import { isIn } from "./ritual-items";
import { usePicturePricer } from "./use-picture-pricer";
import { useSpotPrices } from "./use-spot-prices";
import { useStashDetector } from "./use-stash-detector";

/**
 * Returns the app's pricing mode, in which a click on an item prices it. The overlay has the focus meanwhile, so the
 * game gets no click. The mode ends when the game gets the focus back, but for a copy, or when the marks hide.
 */
export const usePricingMode = createGlobalState(() => {
  const detector = useStashDetector();
  const pricer = usePicturePricer();
  const spots = useSpotPrices();
  const poeninja = usePoeninja();
  const ritualClicks = createRitualClicks(detector, pricer);
  const isOn = shallowRef(false);

  function leave() {
    if (!isOn.value) return;
    isOn.value = false;
    pricer.dropQueue();
  }

  const focusGame = () => {
    Host.sendEvent({ name: "OVERLAY->MAIN::focus-game", payload: undefined });
  };

  const findItem = (id: string) =>
    detector.state.items.find((item) => itemId(item) === id);

  /** Returns the middle of an item on the screen, for the mouse of a player who selected it with a controller. */
  function placeFor(id: string) {
    const item = cursorElement() && findItem(id);
    if (!item) return null;
    // The middle of a box of two items is on the line between them, so in a Ritual the mouse goes to the middle of a cell
    const place = detector.state.ritual
      ? {
          x: item.x + Math.floor((item.w - 1) / 2),
          y: item.y + Math.floor((item.h - 1) / 2),
          w: 1,
          h: 1,
        }
      : item;
    const { left, top, width, height } = itemRect(place, detector.state.grid);
    return {
      x: Math.round(window.screenX + left + width / 2),
      y: Math.round(window.screenY + top + height / 2),
    };
  }

  function copy(id: string) {
    const at = placeFor(id);
    startCopy(at);
    Host.sendEvent({ name: "OVERLAY->MAIN::copy-item", payload: { id, at } });
  }

  /** Handles a click on the buttons beside the bar or on an item, whose text main then copies in the game. */
  function press(id: string) {
    if (id === CLOSE_BUTTON) {
      const hadFocus = isOn.value;
      leave();
      detector.hide();
      if (hadFocus) focusGame();
    } else if (id === MODE_BUTTON) {
      if (isOn.value) {
        leave();
        // A controller goes on with the buttons
        if (!pricesUse.value) focusGame();
      } else if (detector.state.open) {
        // The player can have changed the tab, as before a new picture
        if (!canCapture()) {
          detector.showWithoutPicture(detector.state.ritual);
        }
        isOn.value = true;
        Host.sendEvent({
          name: "OVERLAY->MAIN::focus-overlay",
          payload: undefined,
        });
      }
    } else if (isOn.value && findItem(id) && pricer.startCopy(id)) {
      copy(id);
    }
  }

  /** Returns the cell that has the middle of a pixel of the overlay, as Chromium draws the boxes. */
  function cellAt(x: number, y: number) {
    const { left, top, cell } = detector.state.grid;
    return {
      x: Math.floor((x + 0.5 - left) / cell),
      y: Math.floor((y + 0.5 - top) / cell),
    };
  }

  /** Prices the item under the mouse where the picture shows none: in a Ritual, or one copy at a time without a picture. */
  function pressAt(x: number, y: number) {
    if (!isOn.value) return;
    if (!canCapture()) {
      if (!isCopying()) copy(spots.click(x, y));
    } else if (detector.state.ritual) {
      const cell = cellAt(x, y);
      const { columns, rows } = detector.state.size;
      if (isIn(cell, { x: 0, y: 0, w: columns, h: rows })) {
        press(ritualClicks.add(cell));
      }
    }
  }

  /** Prices an item with a result again, which needs another copy only when it was never searched. */
  function reprice(id: string) {
    if (!isOn.value || !findItem(id)) return;
    if (pricer.reprice(id)) copy(id);
  }

  /** Prices the item that the game copied, unless the cursor left it during the copy. */
  function copied(result: {
    id: string;
    text: string | null;
    area: CursorArea;
  }) {
    endCopy();
    if (spots.copied(result.id, result.text, result.area)) return;
    const item = findItem(result.id);
    if (!item) return;
    const { left, top, width, height } = itemRect(item, detector.state.grid);
    const x = window.screenX + left;
    const y = window.screenY + top;
    const { area } = result;
    const hasStayed =
      area.left >= x &&
      area.top >= y &&
      area.right <= x + width &&
      area.bottom <= y + height;
    const text = hasStayed ? result.text : null;
    if (detector.state.ritual) {
      const cells = [
        cellAt(area.left - window.screenX, area.top - window.screenY),
        cellAt(area.right - window.screenX, area.bottom - window.screenY),
      ] as const;
      ritualClicks.copied(item, text, cells, !isCopying());
    } else {
      pricer.copied(result.id, text);
    }
  }

  Host.onEvent("MAIN->OVERLAY::focus-change", ({ overlay }) => {
    if (!overlay && !isCopying()) leave();
  });
  watch(
    () => detector.state.open,
    (isOpen) => {
      if (isOpen) {
        poeninja.queuePricesFetch();
      } else if (isOn.value) {
        leave();
        // Without the marks, nothing in the overlay would show that it has the focus
        focusGame();
      }
    },
  );

  return { isOn, press, pressAt, reprice, copied, isCopying };
});
