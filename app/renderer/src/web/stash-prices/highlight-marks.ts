/** Returns the mark of each item in the stash tab from its price, and places the marks, the progress bar and the cells. */

import type { ListingPrice } from "./price-item";
import type { ItemPlace } from "./picture-items";
import type { PriceCounts } from "./price-counts";
import {
  folderCells,
  type Grid,
  type GridSize,
  NORMAL_SIDE,
} from "./stash-grid";

export type ThresholdCurrency = "chaos" | "exalted" | "div";

/** An item is trash when the value of its whole stack is below this amount of the currency. */
export interface TrashThreshold {
  amount: number;
  currency: ThresholdCurrency;
}

export const DEFAULT_THRESHOLD_AMOUNT = 1;

// The price file prices each item in Divine Orbs, so a Divine Orb needs no price of its own
const CURRENCY_NAMES = { chaos: "Chaos Orb", exalted: "Exalted Orb" } as const;

/** From this share of a Divine Orb on, `autoCurrency()` writes a value as one. */
const ONE_DIVINE = 0.94;

/** The progress bar's height and its gap to the grid, in cells of a normal tab. */
const BAR_HEIGHT = 0.45;
const BAR_GAP = 0.1;
/** Where the bar starts, right of the game's chat icon, which ends 11 pixels into the grid at 2560 x 1440. */
const BAR_INSET = 0.25;

/** How far the bar is above the grid of a Ritual, in cells: right above the window's title. */
const RITUAL_BAR = 3.1;

/** `valuable` and `trash` for a priced item, `unpriced` for an item that has no price, `pricing` during its search. */
export type MarkKind = "valuable" | "trash" | "unpriced" | "pricing";

export interface HighlightToggles {
  valuable: boolean;
  trash: boolean;
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ItemMark extends Rect {
  id: string;
  kind: MarkKind;
  /** The price of a valuable or a trash item: Divine Orbs for the whole stack. */
  price: { value: number; low: number; high: number } | null;
}

export interface ProgressBar extends Rect {
  done: number;
  total: number;
  /** The part of the bar that is filled, from 0 to 1. */
  share: number;
}

/** The area of the tab's grid, with the size of its cells. */
export interface GridCells extends Rect {
  cell: number;
}

export interface HighlightInput {
  open: boolean;
  size: GridSize;
  ritual: boolean;
  folder: boolean;
  controller: boolean;
  grid: Grid;
  items: ReadonlyArray<ItemPlace & { id: string }>;
  prices: ReadonlyMap<string, ListingPrice>;
  counts: PriceCounts;
  /** The trash threshold in Divine Orbs, or null when the price file has no price for its currency. */
  threshold: number | null;
  toggles: HighlightToggles;
  alignmentView: boolean;
}

export interface HighlightView {
  marks: ItemMark[];
  bar: ProgressBar | null;
  cells: GridCells | null;
}

/** Returns a threshold amount the settings keep: 0 or more, or 1 for a value that is not a number. */
export function clampThresholdAmount(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_THRESHOLD_AMOUNT;
  return Math.max(0, value);
}

/** Returns the lowest amount that is written as `amount` over the stash. An item with that price is not below the threshold. */
function lowestWrittenAs(amount: number, currency: ThresholdCurrency): number {
  if (currency === "div" && amount === 1) return ONE_DIVINE;
  if (amount < 0.1) return amount;
  return amount - (amount > 10 ? 0.5 : 0.05);
}

/** Returns the value below which an item is trash, in Divine Orbs, or null when the price file has no price for it. */
export function thresholdInDivine(
  threshold: TrashThreshold,
  unitPrice: (name: string) => number | undefined,
): number | null {
  const amount = lowestWrittenAs(
    clampThresholdAmount(threshold.amount),
    threshold.currency,
  );
  if (threshold.currency === "div") return amount;
  const price = unitPrice(CURRENCY_NAMES[threshold.currency]);
  if (price === undefined || !Number.isFinite(price) || price <= 0) return null;
  return amount * price;
}

/** Returns whether a price is below the trash threshold and the item cannot be worth more. */
export function isTrash(
  price: Extract<ListingPrice, { status: "priced" }>,
  threshold: number | null,
): boolean {
  return threshold !== null && price.value < threshold && !price.isAtLeast;
}

/**
 * Returns the mark of an item: valuable or trash for a priced one when that highlight is on, a plain mark for one
 * without a price, a light one while a search prices it, and none while it waits. Without a threshold no item is trash.
 */
export function markKind(
  price: ListingPrice | undefined,
  threshold: number | null,
  toggles: HighlightToggles,
): MarkKind | null {
  switch (price?.status) {
    case "priced":
      if (isTrash(price, threshold)) {
        return toggles.trash ? "trash" : null;
      }
      return toggles.valuable ? "valuable" : null;
    case "pricing":
      return "pricing";
    case "too-few":
    case "cannot-read":
    case "failed":
      return "unpriced";
    default:
      return null;
  }
}

/** Returns the CSS that places a rectangle over the game. */
export function rectStyle(rect: Rect) {
  return {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  };
}

/** Returns where an item is over the game: its cells in the tab's grid. */
export function itemRect({ x, y, w, h }: ItemPlace, grid: Grid): Rect {
  return {
    left: grid.left + x * grid.cell,
    top: grid.top + y * grid.cell,
    width: w * grid.cell,
    height: h * grid.cell,
  };
}

/** Returns what the layer over the stash draws: the marks and the progress bar while the tab is open, and the cells. */
export function highlightView(input: HighlightInput): HighlightView {
  const { grid } = input;
  const width = input.size.columns * grid.cell;
  const height = input.size.rows * grid.cell;
  const cells = input.alignmentView
    ? {
        left: grid.left,
        top: grid.top,
        width,
        height,
        cell: grid.cell,
      }
    : null;
  if (!input.open) return { marks: [], bar: null, cells };

  const marks = input.items.flatMap((item): ItemMark[] => {
    const price = input.prices.get(item.id);
    const kind = markKind(price, input.threshold, input.toggles);
    if (kind === null) return [];
    const value =
      price?.status === "priced"
        ? { value: price.value, low: price.low, high: price.high }
        : null;
    return [{ id: item.id, kind, ...itemRect(item, grid), price: value }];
  });
  const normalCell = width / NORMAL_SIDE;
  const { done, total } = input.counts;
  const inset = input.ritual ? 0 : BAR_INSET * normalCell;
  // At the same place for both kinds of tab: under the grid of one in a folder
  const underTab =
    height +
    (BAR_GAP + (input.folder ? 0 : folderCells(input.controller))) * normalCell;
  const bar = {
    left: grid.left + inset,
    top: grid.top + (input.ritual ? -RITUAL_BAR * normalCell : underTab),
    width: width - inset,
    height: BAR_HEIGHT * normalCell,
    done,
    total,
    share: total > 0 ? done / total : 0,
  };
  return { marks, bar, cells };
}
