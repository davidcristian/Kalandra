/** Returns what the pricing mode draws over the stash: a box around each item, and its own button. */

import type { ReadingButton } from "@ipc/screen-reading";
import { itemRect, type ItemMark, type Rect } from "./highlight-marks";
import type { ListingPrice } from "./price-item";
import type { Grid } from "./stash-grid";
import type { ItemPlace } from "./picture-items";

/** The id of the button that turns the pricing mode on and off. The buttons of the items have the id of `itemId()`. */
export const MODE_BUTTON = "pricing-mode";

/** The id of the button that hides the marks. */
export const CLOSE_BUTTON = "hide-marks";

/** Returns the id of an item in the picture: its place in the tab. */
export function itemId({ x, y }: Pick<ItemPlace, "x" | "y">): string {
  return `item-${x}-${y}`;
}

/** The widths of the buttons beside the progress bar and the gap before each, in heights of the bar. */
const MODE_WIDTH = 5.5;
const CLOSE_WIDTH = 1.2;
const GAP = 0.2;

/** A click prices the item of `offer` and `failed`, and `none` is an item that cannot get a price. */
export type BoxState =
  | "offer"
  | "failed"
  | "waiting"
  | "searching"
  | "valuable"
  | "trash"
  | "none";

export interface PricingBox extends Rect {
  id: string;
  state: BoxState;
  price: ItemMark["price"];
  isClickable: boolean;
  /** Whether the item has its result and a button that prices it again. */
  isDone: boolean;
}

export interface PricingInput {
  grid: Grid;
  items: readonly ItemPlace[];
  /** The price of each item that the user clicked, by `itemId()`. */
  prices: ReadonlyMap<string, ListingPrice>;
  /** The trash threshold in Divine Orbs, or null when the price file has no price for its currency. */
  threshold: number | null;
}

function boxState(
  price: ListingPrice | undefined,
  threshold: number | null,
): BoxState {
  switch (price?.status) {
    case "priced":
      return threshold !== null && price.value < threshold
        ? "trash"
        : "valuable";
    case "pricing":
      return "searching";
    case "failed":
      return "failed";
    case "too-few":
    case "cannot-read":
      return "none";
    case "queued":
      return "waiting";
    default:
      return "offer";
  }
}

/** Returns the box of each item in the picture. */
export function pricingBoxes(input: PricingInput): PricingBox[] {
  return input.items.map((place) => {
    const id = itemId(place);
    const price = input.prices.get(id);
    const state = boxState(price, input.threshold);
    const item = itemRect(place, input.grid);
    return {
      id,
      state,
      ...item,
      price:
        price?.status === "priced"
          ? { value: price.value, low: price.low, high: price.high }
          : null,
      isClickable: state === "offer" || state === "failed",
      isDone: ["valuable", "trash", "none"].includes(state),
    };
  });
}

/** The progress bar and the buttons right of it. */
export interface BarParts<T extends Rect> {
  bar: T;
  /** The button of the pricing mode, or null without that mode. */
  mode: Rect | null;
  close: Rect;
}

/** Returns the progress bar without its right end, and the buttons there. */
export function splitBar<T extends Rect>(
  bar: T,
  hasMode: boolean,
): BarParts<T> {
  let end = bar.left + bar.width;
  const take = (widthInHeights: number): Rect => {
    const width = widthInHeights * bar.height;
    const left = end - width;
    end = left - GAP * bar.height;
    return { left, top: bar.top, width, height: bar.height };
  };
  const close = take(CLOSE_WIDTH);
  const mode = hasMode ? take(MODE_WIDTH) : null;
  return { bar: { ...bar, width: end - bar.left }, mode, close };
}

/** Returns the place of a note under the progress bar and its buttons. */
export function noteRect({ bar, close }: BarParts<Rect>): Rect {
  return {
    left: bar.left,
    top: bar.top + (1 + 2 * GAP) * bar.height,
    width: close.left + close.width - bar.left,
    height: bar.height,
  };
}

/** Returns a button for main, which takes its click while the game is active. */
export function readingButton(
  id: string,
  { left, top, width, height }: Rect,
): ReadingButton {
  return { id, x: left, y: top, width, height };
}
