import {
  type CellState,
  classifyCells,
  type PixelImage,
} from "./cell-classifier";
import type { StashListing } from "./stash-listings";
import {
  type Grid,
  GRID_PLACES,
  needsQuad,
  sideOf,
  type TabLayout,
} from "./stash-grid";

type Place = Pick<StashListing, "x" | "y" | "w" | "h">;

/** Below this count of item cells, almost all cells must match, since other tabs can be nearly as empty. */
export const FEW_ITEM_CELLS = 3;
export const MIN_FEW_AGREEMENT = 0.99;

/** The share of the item cells, and of all cells, that must match the listings. */
export const MIN_AGREEMENT = 0.9;

/** How a layout of cells matches the listings. */
export interface LayoutMatch {
  /** The cells under the listings. */
  itemCells: number;
  /** The share of the item cells that look filled. */
  items: number;
  /** The share of all cells that look as the listings say: filled under a listing, empty elsewhere. */
  cells: number;
}

export interface TabMatch extends LayoutMatch, TabLayout {
  seen: boolean;
}

/** A frame's cells read with one layout, and how they match the listings. */
export interface LayoutReading extends TabMatch {
  states: CellState[];
}

/** Returns which cells of a grid with `side` cells on a side hold a listing, row by row. */
export function expectedCells(
  listings: readonly Place[],
  side: number,
): boolean[] {
  const filled = new Array<boolean>(side * side).fill(false);
  for (const listing of listings) {
    for (let row = listing.y; row < listing.y + listing.h; row++) {
      for (let column = listing.x; column < listing.x + listing.w; column++) {
        if (row >= 0 && row < side && column >= 0 && column < side) {
          filled[row * side + column] = true;
        }
      }
    }
  }
  return filled;
}

/** Returns how many cells the listings fill, in a quad tab when they need one. */
export function countItemCells(listings: readonly Place[]): number {
  return expectedCells(listings, sideOf(needsQuad(listings))).filter(Boolean)
    .length;
}

/** Compares the states of the cells with the cells the listings fill. */
export function compareLayout(
  states: readonly CellState[],
  expected: readonly boolean[],
): LayoutMatch {
  let itemCells = 0;
  let itemsSeen = 0;
  let matching = 0;
  expected.forEach((filled, at) => {
    if (filled) itemCells += 1;
    if (filled && states[at] === "filled") itemsSeen += 1;
    if (states[at] === (filled ? "filled" : "empty")) matching += 1;
  });
  return {
    itemCells,
    items: itemCells === 0 ? 0 : itemsSeen / itemCells,
    cells: expected.length === 0 ? 0 : matching / expected.length,
  };
}

/** Returns whether a layout shows the tab: most item cells and most cells match. Without item cells `items` is 0. */
export function showsTab(
  match: LayoutMatch,
  minItems = MIN_AGREEMENT,
): boolean {
  const few = match.itemCells < FEW_ITEM_CELLS;
  return (
    match.items >= minItems &&
    match.cells >= (few ? MIN_FEW_AGREEMENT : MIN_AGREEMENT)
  );
}

/**
 * Compares an image of the game window with the listings of the tab at each of `GRID_PLACES`: as a quad tab, and also as
 * a normal tab when the listings fit one. With the layout `shown` by the grid's lines, it compares only that one.
 * Returns one reading per layout.
 */
export function readLayouts(
  image: PixelImage,
  gridOf: (layout: TabLayout) => Grid,
  listings: readonly Place[],
  shown: TabLayout | null = null,
): LayoutReading[] {
  const kinds = needsQuad(listings) ? [true] : [false, true];
  const layouts = kinds
    .flatMap((quad) => GRID_PLACES.map((place) => ({ quad, ...place })))
    .filter(
      ({ quad, folder, controller }) =>
        shown === null ||
        (folder === shown.folder &&
          controller === shown.controller &&
          (quad === shown.quad || kinds.length === 1)),
    );
  return layouts.map((layout) => {
    const side = sideOf(layout.quad);
    const states = classifyCells(image, gridOf(layout), side);
    const match = compareLayout(states, expectedCells(listings, side));
    return { ...match, ...layout, seen: showsTab(match), states };
  });
}

/** Returns the reading that shows the tab, or else the one where more cells match. */
export function bestReading(readings: readonly LayoutReading[]): LayoutReading {
  return readings.reduce((best, match) =>
    (match.seen && !best.seen) ||
    (match.seen === best.seen && match.cells > best.cells)
      ? match
      : best,
  );
}
