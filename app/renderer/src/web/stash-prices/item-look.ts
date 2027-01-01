/** Describes what an item in a picture of a stash tab looks like, so that the same one is found in a later picture. */

import {
  CORNER_INSET,
  isHovered,
  isUnusable,
  type PixelImage,
} from "./cell-classifier";
import { colorAt, hasFrame, type ItemPlace, lightAt } from "./picture-items";
import type { Grid } from "./stash-grid";

/** The average color of each of 3 x 3 parts of an item, with its background, since the art of a jewel can have the same hue. */
export type ItemLook = readonly number[];

/** An item of a picture. It has no look under the mouse, which changes its background, or where `withLooks()` gives none. */
export interface ShownItem extends ItemPlace {
  look?: ItemLook;
}

const PARTS = 3;
/** The distance between two samples, in cells, and from the edge of an item to the first one: the search of the stash draws a frame there. */
const STEP = 1 / 32;
const EDGE = 1 / 8;
/**
 * The most that the colors of one item differ on average between two pictures. In crops of real tabs it was at most 1.2,
 * and 4.8 when the game window had moved. Of the pairs of items of one size in a real tab, 19 of 20 differed by more than 9.
 */
const MAX_DIFFERENCE = 5;

/** The least brightness of a pixel that counts for the color of the art, the fewest of them, and how often one is read, in cells. */
const COLORED_LIGHT = 60;
const COLORED_COUNT = 10;
const COLORED_STEP = 1 / 16;
/**
 * The most that the colors of half of the pixels of gray art are apart: 14 of 255 in a real tab with a search, where 5 of
 * the 6 found items had 25 or more. In one without a search, 6 of 34 items were as gray, so only a gray tab counts.
 */
const GRAY_SPREAD = 14;
const GRAY_SHARE = 0.5;
/** The fewest sides of a found item with a frame. Of 70 real items without a search, none had one on any side. */
const FRAMED_SIDES = 2;

/** Returns whether at least two of the corners of an item have the background of the item under the mouse. */
function isUnderMouse(
  image: PixelImage,
  grid: Grid,
  { x, y, w, h }: ItemPlace,
): boolean {
  const corners = [x + CORNER_INSET, x + w - CORNER_INSET].flatMap((column) =>
    [y + CORNER_INSET, y + h - CORNER_INSET].map((row) =>
      colorAt(
        image,
        grid.left + column * grid.cell,
        grid.top + row * grid.cell,
      ),
    ),
  );
  return (
    corners.filter(([red, green, blue]) => isHovered(red, green, blue))
      .length >= 2
  );
}

/** How bright the blue background of an item is, compared with the red one that it has while the character cannot use it. */
const BLUE_OF_RED = 0.7;

/** Returns the color with a blue background in place of a red one, since the same item has the other for another character. */
function asUsable([red, green, blue]: readonly number[]): readonly number[] {
  return isUnusable(red, green, blue)
    ? [blue, green, red * BLUE_OF_RED]
    : [red, green, blue];
}

export function itemLook(
  image: PixelImage,
  grid: Grid,
  item: ItemPlace,
): ItemLook | undefined {
  if (isUnderMouse(image, grid, item)) return undefined;
  const { x, y, w, h } = item;
  const sums = new Array<number>(PARTS * PARTS * 3).fill(0);
  const counts = new Array<number>(PARTS * PARTS).fill(0);
  for (let down = EDGE; down <= h - EDGE; down += STEP) {
    for (let across = EDGE; across <= w - EDGE; across += STEP) {
      const part =
        Math.floor((down / h) * PARTS) * PARTS +
        Math.floor((across / w) * PARTS);
      const column = grid.left + (x + across) * grid.cell;
      const row = grid.top + (y + down) * grid.cell;
      counts[part] += 1;
      asUsable(colorAt(image, column, row)).forEach((value, color) => {
        sums[part * 3 + color] += value;
      });
    }
  }
  return sums.map((sum, at) => sum / counts[Math.floor(at / 3)]);
}

/** Returns how far the colors of half of the bright pixels of an item are apart, or null with too few of them. */
function colorSpread(
  image: PixelImage,
  grid: Grid,
  { x, y, w, h }: ItemPlace,
): number | null {
  const spreads: number[] = [];
  for (let down = EDGE; down <= h - EDGE; down += COLORED_STEP) {
    for (let across = EDGE; across <= w - EDGE; across += COLORED_STEP) {
      const column = grid.left + (x + across) * grid.cell;
      const row = grid.top + (y + down) * grid.cell;
      if (lightAt(image, column, row) < COLORED_LIGHT) continue;
      const color = colorAt(image, column, row);
      spreads.push(Math.max(...color) - Math.min(...color));
    }
  }
  if (spreads.length < COLORED_COUNT) return null;
  spreads.sort((a, b) => a - b);
  return spreads[Math.floor(spreads.length / 2)];
}

/** Returns whether the search of the stash is on: it frames the items that it finds, and makes the art of all others gray. */
function isSearched(
  image: PixelImage,
  grid: Grid,
  items: readonly ItemPlace[],
): boolean {
  const isFramed = ({ x, y, w, h }: ItemPlace) =>
    [
      hasFrame(image, grid, { x: x - 1, y }, false),
      hasFrame(image, grid, { x: x + w - 1, y }, false),
      hasFrame(image, grid, { x, y: y - 1 }, true),
      hasFrame(image, grid, { x, y: y + h - 1 }, true),
    ].filter(Boolean).length >= FRAMED_SIDES;
  const isGray = (item: ItemPlace) => {
    const spread = colorSpread(image, grid, item);
    return spread !== null && spread <= GRAY_SPREAD;
  };
  return (
    items.some(isFramed) ||
    items.filter(isGray).length > items.length * GRAY_SHARE
  );
}

/** Returns the items of a picture with their looks, and without them during a search, since items of two colors then look the same. */
export function withLooks(
  image: PixelImage,
  grid: Grid,
  items: readonly ItemPlace[],
): ShownItem[] {
  if (isSearched(image, grid, items)) return [...items];
  return items.map((item) => ({ ...item, look: itemLook(image, grid, item) }));
}

/** Returns whether two items have the same size and look the same. Without a look, nothing tells. */
export function looksLike(a: ShownItem, b: ShownItem): boolean {
  if (!a.look || !b.look || a.w !== b.w || a.h !== b.h) return false;
  const { look } = b;
  const difference = a.look.reduce(
    (sum, value, at) => sum + Math.abs(value - look[at]),
    0,
  );
  return difference <= MAX_DIFFERENCE * look.length;
}
