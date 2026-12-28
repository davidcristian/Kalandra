import { createGlobalState } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import type { CursorArea } from "@ipc/screen-reading";
import { parseClipboard } from "@/parser";
import { useViewport } from "@/web/screen-reading/viewport";
import type { ItemPlace } from "./picture-items";
import { GRID_CELL } from "./stash-grid";
import { usePicturePricer } from "./use-picture-pricer";
import { useStashDetector } from "./use-stash-detector";

/** A place that the user clicked, in CSS pixels of the overlay, and the text of the item there once the game copied it. */
interface Spot {
  id: string;
  x: number;
  y: number;
  text: string | null;
  /** Whether it replaces an earlier click on the same item. */
  isAgain: boolean;
}

function sizeOf(text: string): Pick<ItemPlace, "w" | "h"> {
  const item = parseClipboard(text);
  const { w = 1, h = 1 } = item.isOk() ? item.value.info : {};
  return { w, h };
}

/** Returns the items that the user clicked in the pricing mode where no picture shows them, each at the place of its click. */
export const useSpotPrices = createGlobalState(() => {
  const pricer = usePicturePricer();
  const detector = useStashDetector();
  const viewport = useViewport();
  const spots = shallowRef<readonly Spot[]>([]);
  let count = 0;

  const cell = () => GRID_CELL * viewport.value.height;

  const isWithin = (spot: Spot, { x, y }: Spot, across: number, down: number) =>
    Math.abs(spot.x - x) < across && Math.abs(spot.y - y) < down;

  /** Removes the other spots for which `isSame` holds, and returns whether there was one. */
  function replace(id: string, isSame: (spot: Spot) => boolean): boolean {
    const old = spots.value.filter((spot) => spot.id !== id && isSame(spot));
    for (const spot of old) pricer.forget(spot.id);
    spots.value = spots.value.filter((spot) => !old.includes(spot));
    return old.length > 0;
  }

  function set(changed: Spot) {
    spots.value = [
      ...spots.value.filter(({ id }) => id !== changed.id),
      changed,
    ];
  }

  function remove(id: string) {
    pricer.forget(id);
    spots.value = spots.value.filter((spot) => spot.id !== id);
  }

  watch([() => detector.state.items, viewport], () => {
    for (const { id } of spots.value) pricer.forget(id);
    spots.value = [];
  });

  return {
    /** Each clicked place whose item has a price or waits for one. */
    spots: computed(() =>
      spots.value.flatMap(({ id, x, y }) => {
        const price = pricer.prices.value.get(id);
        return price ? [{ id, x, y, price }] : [];
      }),
    ),
    /** Notes a click, and returns the id for the copy of the item there. */
    click(x: number, y: number): string {
      const spot = { id: `spot-${++count}`, x, y, text: null, isAgain: false };
      // Half a cell of a quad tab, whose items are next to each other
      const reach = cell() / 4;
      const isAgain = replace(spot.id, (old) =>
        isWithin(old, spot, reach, reach),
      );
      set({ ...spot, isAgain });
      pricer.startCopy(spot.id);
      return spot.id;
    },
    /** Prices the text that the game copied for a click, and returns whether `id` is one. A click on no item leaves nothing. */
    copied(id: string, text: string | null, area: CursorArea): boolean {
      const spot = spots.value.find((clicked) => clicked.id === id);
      if (!spot) return false;
      const x = window.screenX + spot.x;
      const y = window.screenY + spot.y;
      const reach = cell() / 4;
      const hasStayed =
        area.left > x - reach &&
        area.top > y - reach &&
        area.right < x + reach &&
        area.bottom < y + reach;
      if (!hasStayed) {
        pricer.copied(id, null);
      } else if (text === null) {
        remove(id);
      } else {
        const { w, h } = sizeOf(text);
        const isKnown = replace(
          id,
          (old) =>
            old.text === text &&
            isWithin(old, spot, (w - 0.5) * cell(), (h - 0.5) * cell()),
        );
        set({ ...spot, text });
        pricer.copied(id, text, spot.isAgain || isKnown);
      }
      return true;
    },
  };
});
