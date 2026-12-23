/** Finds the items in the Favours window of a Ritual, whose corners the game marks. */

import { classifyCells, type PixelImage } from "./cell-classifier";
import {
  colorAt,
  type ItemPlace,
  itemsIn,
  MAX_HEIGHTS,
  onTheLines,
} from "./picture-items";
import { RITUAL_SIZE } from "./ritual-grid";
import type { Grid } from "./stash-grid";

/** Where the background of an item inside the frame of the selected one is read, in cells. */
const INSIDE_FRAME = 0.14;

/** The part of a cell that an ornament is in, from its corner, and the samples on each side of that part. */
const NEAREST = 0.03;
const FARTHEST = 0.33;
const SAMPLES = 8;
const AROUND = [-0.008, 0.008];

/**
 * The ornaments that the game draws in the top left and the bottom right corner of an item larger than one cell, as
 * the mean of 12 items in four screenshots, one of them with HDR on. Each is read from its corner inwards.
 */
// prettier-ignore
const ORNAMENTS = {
  topLeft: [
    43, 35, 27, 26, 14, 3, -2, 0,
    24, 18, 19, 17, 14, -9, -10, -9,
    13, 9, 1, 17, 6, -9, -10, -10,
    2, 9, 8, 7, 5, -10, -11, -10,
    -1, -6, -4, -1, -2, -9, -10, -10,
    -1, -9, -9, -8, -7, -10, -9, -9,
    -4, -9, -10, -9, -9, -8, -8, -8,
    -5, -10, -9, -9, -8, -6, -4, -5,
  ],
  bottomRight: [
    2, 3, 14, 0, 1, 0, -3, -5,
    5, -5, 16, 5, -7, -11, -11, -11,
    19, 12, 19, 17, -3, -12, -12, -12,
    21, 31, 28, 28, 2, -11, -13, -12,
    23, 3, 13, 13, -2, -10, -10, -9,
    13, -11, -14, -10, -9, -9, -10, -4,
    16, -12, -14, -11, -9, -7, -3, -4,
    26, -8, -14, -9, -8, -5, 0, -3,
  ],
};
/** The least likeness of a top left corner, up to 1: those items had 0.95 or more there, and their other cells 0.45 or less. */
const LIKE_TOP_LEFT = 0.7;

/** Returns how alike two pictures are, from -1 to 1, whatever their brightness and contrast. */
function likeness(one: readonly number[], other: readonly number[]): number {
  const centered = (values: readonly number[]) => {
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return values.map((value) => value - mean);
  };
  const [a, b] = [centered(one), centered(other)];
  const product = (x: number[], y: number[]) =>
    x.reduce((sum, value, i) => sum + value * y[i], 0);
  const size = Math.sqrt(product(a, a) * product(b, b));
  return size === 0 ? 0 : product(a, b) / size;
}

/** Returns the red or green, whichever is stronger, of the part of a cell that an ornament can be in. */
function readCorner(
  image: PixelImage,
  grid: Grid,
  { x, y }: { x: number; y: number },
  isBottomRight: boolean,
): number[] {
  const step = (FARTHEST - NEAREST) / SAMPLES;
  const inCell = (sample: number, offset: number) => {
    const from = NEAREST + (sample + 0.5) * step;
    return (isBottomRight ? 1 - from : from) + offset;
  };
  return Array.from({ length: SAMPLES * SAMPLES }, (_, at) => {
    let sum = 0;
    for (const right of AROUND) {
      for (const down of AROUND) {
        const [red, green] = colorAt(
          image,
          grid.left + (x + inCell(at % SAMPLES, right)) * grid.cell,
          grid.top + (y + inCell(Math.floor(at / SAMPLES), down)) * grid.cell,
        );
        sum += Math.max(red, green);
      }
    }
    return sum;
  });
}

/** Returns the items in a picture of the window, row by row: the marked ones by their corners, and the others by their art. */
export function findRitualItems(image: PixelImage, placed: Grid): ItemPlace[] {
  const { columns, rows } = RITUAL_SIZE;
  const grid = onTheLines(image, placed, RITUAL_SIZE);
  const inside = classifyCells(image, grid, columns, rows, INSIDE_FRAME);
  const states = classifyCells(image, grid, columns, rows).map(
    (state, index) => (state === "unknown" ? inside[index] : state),
  );
  const cells = states.map((state, index) => {
    const cell = { x: index % columns, y: Math.floor(index / columns) };
    const isItem = state !== "empty";
    const like = (corner: keyof typeof ORNAMENTS) =>
      isItem
        ? likeness(
            readCorner(image, grid, cell, corner === "bottomRight"),
            ORNAMENTS[corner],
          )
        : 0;
    return {
      ...cell,
      isItem,
      isStart: like("topLeft") >= LIKE_TOP_LEFT,
      end: like("bottomRight"),
    };
  });

  const marked = cells
    .filter((cell) => cell.isStart)
    .map(({ x, y }): ItemPlace => {
      let best = { place: { x, y, w: 1, h: 1 }, end: 0 };
      for (let w = 1; w < MAX_HEIGHTS.length; w++) {
        for (let h = 1; h <= MAX_HEIGHTS[w]; h++) {
          if (x + w > columns || y + h > rows) continue;
          const held = cells.filter(
            (cell) =>
              cell.x >= x && cell.x < x + w && cell.y >= y && cell.y < y + h,
          );
          const isWhole = held.every(
            (cell) =>
              cell.isItem && (!cell.isStart || (cell.x === x && cell.y === y)),
          );
          const { end } = held[held.length - 1];
          if (isWhole && end > best.end) best = { place: { x, y, w, h }, end };
        }
      }
      return best.place;
    });
  for (const { x, y, w, h } of marked) {
    for (let index = 0; index < w * h; index++) {
      states[(y + Math.floor(index / w)) * columns + x + (index % w)] = "empty";
    }
  }
  return [...marked, ...itemsIn(image, grid, states, RITUAL_SIZE)].sort(
    (a, b) => a.y - b.y || a.x - b.x,
  );
}
