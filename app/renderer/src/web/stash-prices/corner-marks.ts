/** Compares the corners of the cells of a Ritual with the ornaments that the game draws in the corners of items. */

import type { PixelImage } from "./cell-classifier";
import { colorAt } from "./picture-items";
import type { Grid } from "./stash-grid";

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
type Corner = keyof typeof ORNAMENTS;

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
  corner: Corner,
): number[] {
  const isBottomRight = corner === "bottomRight";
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

/** Returns how much a corner of a cell looks like the ornament of an item there: items had 0.83 or more in their first corner. */
export function cornerLikeness(
  image: PixelImage,
  grid: Grid,
  cell: { x: number; y: number },
  corner: Corner,
): number {
  return likeness(readCorner(image, grid, cell, corner), ORNAMENTS[corner]);
}
