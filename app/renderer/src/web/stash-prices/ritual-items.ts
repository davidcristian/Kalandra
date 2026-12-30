/** Finds the items in the Favours window of a Ritual, by the division of its cells that fits the picture best. */

import { classifyCells, type PixelImage } from "./cell-classifier";
import { divideCells } from "./divide-cells";
import { findFramedItems, isFrameColor } from "./framed-items";
import { type ItemPlace, onTheLines } from "./picture-items";
import { createPlaceCost } from "./place-cost";
import { RITUAL_SIZE } from "./ritual-grid";
import type { Grid } from "./stash-grid";

/** Where the background of an item inside the frame of the selected one is read, in cells. */
const INSIDE_FRAME = 0.14;

/** The frames of deferred items moved the grid 2.5 pixels off its lines without these. */
const LINE_OPTIONS = { isFrame: isFrameColor, farCost: 0.1 };

/** More than all other costs of a division together, for a place that a click showed to be wrong. */
const DISPROVED = 1000;
/** The cost of a clicked item none of whose cells show in the picture, as under the description of another one. */
const HIDDEN_ITEM = 1.5;
/** What each cell that shows costs a clicked item with others that do not, since it is more likely one of a neighbor. */
const PARTLY_SHOWN = 12;

/** An item whose text the game copied: the cell that the mouse was in, and its size from the game data. */
export interface ClickedItem extends ItemPlace {
  text: string;
}
export type Cell = Pick<ItemPlace, "x" | "y">;

/** Returns whether a cell is one of those of a place. */
export function isIn({ x, y }: Cell, place: ItemPlace): boolean {
  return (
    x >= place.x &&
    x < place.x + place.w &&
    y >= place.y &&
    y < place.y + place.h
  );
}

/** Returns whether a place has another size than an item that was clicked in it, or two different items. */
function isDisproved(place: ItemPlace, clicked: readonly ClickedItem[]) {
  const inside = clicked.filter((item) => isIn(item, place));
  return inside.some(
    ({ w, h, text }) =>
      w !== place.w || h !== place.h || text !== inside[0].text,
  );
}

/** Returns the places in the window that an item of this size can have around the clicked cell. */
function placesAround({ x, y, w, h }: ClickedItem): ItemPlace[] {
  return Array.from({ length: w * h }, (_, at) => ({
    x: x - (at % w),
    y: y - Math.floor(at / w),
    w,
    h,
  })).filter(
    (place) =>
      place.x >= 0 &&
      place.y >= 0 &&
      place.x + w <= RITUAL_SIZE.columns &&
      place.y + h <= RITUAL_SIZE.rows,
  );
}

/**
 * Returns the items in a picture of the window, row by row: the deferred ones by their frame, then the others. Each
 * clicked item gets a place of its own size around its cell, also where the picture shows no item.
 */
export function findRitualItems(
  image: PixelImage,
  placed: Grid,
  clicked: readonly ClickedItem[] = [],
): ItemPlace[] {
  const { columns, rows } = RITUAL_SIZE;
  const grid = onTheLines(image, placed, RITUAL_SIZE, LINE_OPTIONS);
  const inside = classifyCells(image, grid, columns, rows, INSIDE_FRAME);
  const states = classifyCells(image, grid, columns, rows).map(
    (state, index) => (state === "unknown" ? inside[index] : state),
  );
  const cellsOf = ({ x, y, w, h }: ItemPlace) =>
    Array.from(
      { length: w * h },
      (_, at) => (y + Math.floor(at / w)) * columns + x + (at % w),
    );
  const pictureCost = createPlaceCost(image, grid, states, RITUAL_SIZE);

  const framed = findFramedItems(image, grid, RITUAL_SIZE).filter(
    (place) => !isDisproved(place, clicked),
  );
  const unframed = clicked.filter(
    (item) => !framed.some((place) => isIn(item, place)),
  );
  const inFrame = new Set(framed.flatMap(cellsOf));
  const isUsed = (index: number) =>
    (states[index] !== "empty" && !inFrame.has(index)) ||
    unframed.some(({ x, y }) => y * columns + x === index);
  const around = new Set(unframed.flatMap(placesAround).flatMap(cellsOf));

  const others = divideCells(
    (x, y) => isUsed(y * columns + x),
    RITUAL_SIZE,
    (place) => {
      if (isDisproved(place, clicked)) return DISPROVED + pictureCost(place);
      const cells = cellsOf(place);
      const isClicked = clicked.some((item) => isIn(item, place));
      // Only a clicked item can be where the picture shows none, or a frame of another one
      if (!isClicked && !cells.every(isUsed)) return Infinity;
      const shown = cells.filter((index) => states[index] !== "empty").length;
      if (shown === 0) return HIDDEN_ITEM;
      return (
        pictureCost(place) + (shown < cells.length ? PARTLY_SHOWN * shown : 0)
      );
    },
    (x, y) => around.has(y * columns + x),
  );
  const covered = new Set(others.flatMap(cellsOf));
  const kept = others.filter(
    // Something over the window, such as an item's description, has no background of an item. A dimmed deferred item has none either
    (place) =>
      place.w * place.h === 1 ||
      clicked.some((item) => isIn(item, place)) ||
      cellsOf(place).some((index) => states[index] === "filled"),
  );
  const uncovered = framed.filter(
    (place) => !cellsOf(place).some((index) => covered.has(index)),
  );
  return [...uncovered, ...kept].sort((a, b) => a.y - b.y || a.x - b.x);
}
