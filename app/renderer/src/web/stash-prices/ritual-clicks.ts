/** Corrects the boxes of a Ritual with what the user's clicks show: the text of an item gives its exact size. */

import { watch } from "vue";
import { sizeOfText } from "./item-size";
import type { ItemPlace } from "./picture-items";
import type { createPicturePricer } from "./picture-pricer";
import { itemId } from "./pricing-mode";
import { type Cell, type ClickedItem, isIn } from "./ritual-items";
import type { createStashDetector } from "./stash-detector";

type Detector = Pick<
  ReturnType<typeof createStashDetector>,
  "state" | "correctRitual"
>;
type Pricer = Pick<
  ReturnType<typeof createPicturePricer>,
  "prices" | "copied" | "forget" | "move"
>;

export function createRitualClicks(detector: Detector, pricer: Pricer) {
  const { state } = detector;
  /** The items that the game copied, by the id of the box that each is in. */
  let clicked = new Map<string, ClickedItem>();
  /** The boxes that a click outside of all others added, until the game copied their item. */
  const added = new Set<string>();

  watch(
    () => state.reads,
    () => {
      clicked.clear();
      added.clear();
    },
    { flush: "sync" },
  );

  /** Divides the window again, and moves each price to the new box of its item. */
  function correct() {
    const before = state.items;
    detector.correctRitual([...clicked.values()]);
    const newIdOf = (id: string): string | null => {
      const cell = clicked.get(id);
      const place = cell
        ? state.items.find((item) => isIn(cell, item))
        : state.items.find(
            (item) =>
              itemId(item) === id &&
              before.some(
                ({ x, y, w, h }) =>
                  x === item.x && y === item.y && w === item.w && h === item.h,
              ),
          );
      return place ? itemId(place) : null;
    };
    pricer.move(newIdOf);
    clicked = new Map(
      [...clicked].map(([id, item]) => [newIdOf(id) ?? id, item]),
    );
  }

  return {
    /** Adds a box at a cell without one, whose item the picture did not show, and returns its id. */
    add({ x, y }: Cell): string {
      const place = { x, y, w: 1, h: 1 };
      const id = itemId(place);
      state.items = [...state.items, place];
      added.add(id);
      return id;
    },
    /**
     * Prices the item that the game copied while the mouse was between two cells of its box. A correction waits for the
     * last copy, since it can change the ids that the others return with.
     */
    copied(
      box: ItemPlace,
      text: string | null,
      [from, to]: readonly [Cell, Cell],
      isLast: boolean,
    ) {
      const id = itemId(box);
      if (pricer.prices.value.get(id)?.status !== "pricing") return;
      const size = text === null ? null : sizeOfText(text);
      const isSameSize = size?.w === box.w && size.h === box.h;
      const hasStayed = from.x === to.x && from.y === to.y;
      // In a box of two items, the text can be that of either when the mouse moved
      const known = size && !isSameSize && !hasStayed ? null : text;
      // A box of the right size can still be off by a cell, so only a mouse that stayed shows where the item is
      if (known !== null && size && hasStayed) {
        clicked.set(id, { ...from, ...size, text: known });
      }
      if (known === null && added.has(id)) {
        pricer.forget(id);
        state.items = state.items.filter((item) => itemId(item) !== id);
      } else {
        pricer.copied(id, known);
      }
      added.delete(id);
      if (isLast && clicked.size > 0) correct();
    },
  };
}
