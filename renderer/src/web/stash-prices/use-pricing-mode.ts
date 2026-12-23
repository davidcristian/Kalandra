import { createGlobalState } from "@vueuse/core";
import { shallowRef, watch } from "vue";
import type { CursorArea } from "@ipc/screen-reading";
import { Host } from "@/web/background/IPC";
import { usePoeninja } from "@/web/background/Prices";
import { itemRect } from "./highlight-marks";
import { CLOSE_BUTTON, itemId, MODE_BUTTON } from "./pricing-mode";
import { usePicturePricer } from "./use-picture-pricer";
import { picksItems, useStashDetector } from "./use-stash-detector";

/**
 * Returns the app's pricing mode, in which a click on an item prices it. The overlay has the focus meanwhile, so the
 * game gets no click. The mode ends when the game gets the focus back, but for a copy, or when the marks hide.
 */
export const usePricingMode = createGlobalState(() => {
  const detector = useStashDetector();
  const pricer = usePicturePricer();
  const poeninja = usePoeninja();
  const isOn = shallowRef(false);
  let copies = 0;

  function leave() {
    if (!isOn.value) return;
    isOn.value = false;
    pricer.dropQueue();
  }

  const focusGame = () => {
    Host.sendEvent({ name: "OVERLAY->MAIN::focus-game", payload: undefined });
  };

  function copy(id: string) {
    copies += 1;
    Host.sendEvent({ name: "OVERLAY->MAIN::copy-item", payload: { id } });
  }

  const findItem = (id: string) =>
    detector.state.items.find((item) => itemId(item) === id);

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
        focusGame();
      } else if (picksItems()) {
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

  /** Prices an item with a result again, which needs another copy only when it was never searched. */
  function reprice(id: string) {
    if (isOn.value && findItem(id) && pricer.reprice(id)) copy(id);
  }

  /** Prices the item that the game copied, unless the cursor left it during the copy. */
  function copied(result: {
    id: string;
    text: string | null;
    area: CursorArea;
  }) {
    copies = Math.max(0, copies - 1);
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
    pricer.copied(result.id, hasStayed ? result.text : null);
  }

  /** Whether the game has the focus only for a moment, to copy an item. */
  const isCopying = () => copies > 0;

  Host.onEvent("MAIN->OVERLAY::focus-change", ({ overlay }) => {
    if (!overlay && !isCopying()) leave();
  });
  watch(
    () => detector.state.open && picksItems(),
    (available) => {
      if (available) poeninja.queuePricesFetch();
      else leave();
    },
  );

  return { isOn, press, reprice, copied, isCopying };
});
