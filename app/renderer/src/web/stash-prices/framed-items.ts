/** Finds the deferred items of a Ritual, by the frame that the game draws along the inside of their cells. */

import type { PixelImage } from "./cell-classifier";
import { colorAt, type ItemPlace, MAX_HEIGHTS } from "./picture-items";
import type { Grid, GridSize } from "./stash-grid";

/** How far inside the edge of a cell the frame is, in cells: beside the line between the cells, up to 0.12 in a screenshot. */
const NEAREST = 0.03;
const DEEPEST = 0.15;
/** How far outside the edge the dark gap around the frame can start, in cells. Art that crosses the edge has no gap. */
const OUTSIDE = 0.05;
/** The most green of the gap, also where the red border of the window is beside it. The frame has 50 or more. */
const GAP_GREEN = 35;
/** Where a side is read, in cells: the frame's corners are rounded. */
const FIRST = 0.12;
const LAST = 0.88;
const STEP = 1 / 32;
/** The least part of a side that the frame covers. The stack size and the badge cover some of it. */
const MIN_SHARE = 0.8;

/** The least red of the frame, which is about (110, 85, 55), and how much more red than blue it has. */
const LEAST_RED = 50;
const LEAST_GOLD = 15;
/** The most blue of the frame for its red, except at its edges. The lines between the cells are paler, with 0.7 or more. */
const MOST_BLUE = 0.66;
/** Fire and the ornaments of other items have more red than this beside their green. */
const MOST_ORANGE = 45;

type Side = "left" | "right" | "top" | "bottom";

/** Returns whether a color can be that of the frame. That of the lines between the cells can be too. */
function isGold([red, green, blue]: number[]): boolean {
  return (
    red >= LEAST_RED &&
    red - blue >= LEAST_GOLD &&
    red - green <= MOST_ORANGE &&
    green > blue
  );
}

/** Returns whether a color is that of the frame and not of a line between the cells. */
export function isFrameColor(color: number[]): boolean {
  return isGold(color) && color[2] <= MOST_BLUE * color[0];
}

/** Returns whether a straight line of the frame is inside one side of a cell, with a gap between it and the edge. */
function hasSide(
  image: PixelImage,
  grid: Grid,
  { x, y }: { x: number; y: number },
  side: Side,
): boolean {
  const { left, top, cell } = grid;
  const nearest = Math.ceil(NEAREST * cell);
  const deepest = Math.ceil(DEEPEST * cell);
  const framed = new Array<number>(deepest + 1).fill(0);
  let samples = 0;
  for (let along = FIRST; along <= LAST; along += STEP) {
    samples += 1;
    let hasGap = false;
    for (let deep = -Math.ceil(OUTSIDE * cell); deep <= deepest; deep++) {
      const [column, row] = {
        left: [x * cell + deep, (y + along) * cell],
        right: [(x + 1) * cell - deep, (y + along) * cell],
        top: [(x + along) * cell, y * cell + deep],
        bottom: [(x + along) * cell, (y + 1) * cell - deep],
      }[side];
      const color = colorAt(image, left + column, top + row);
      if (color[1] <= GAP_GREEN) hasGap = true;
      if (hasGap && deep >= nearest && isGold(color)) framed[deep] += 1;
    }
  }
  return framed.some((count) => count >= MIN_SHARE * samples);
}

/** Returns the places whose whole outline has the frame, except those that a line with a frame on both sides divides into two items. */
export function findFramedItems(
  image: PixelImage,
  grid: Grid,
  { columns, rows }: GridSize,
): ItemPlace[] {
  const known = new Map<string, boolean>();
  const has = (x: number, y: number, side: Side) => {
    const key = `${x},${y},${side}`;
    const value = known.get(key) ?? hasSide(image, grid, { x, y }, side);
    known.set(key, value);
    return value;
  };
  const each = (count: number, test: (at: number) => boolean) =>
    Array.from({ length: count }, (_, at) => at).every(test);
  const isFramed = ({ x, y, w, h }: ItemPlace) =>
    each(
      h,
      (at) => has(x, y + at, "left") && has(x + w - 1, y + at, "right"),
    ) &&
    each(w, (at) => has(x + at, y, "top") && has(x + at, y + h - 1, "bottom"));
  const isDivided = ({ x, y, w, h }: ItemPlace) =>
    !each(
      w - 1,
      (cut) =>
        !each(
          h,
          (at) =>
            has(x + cut, y + at, "right") && has(x + cut + 1, y + at, "left"),
        ),
    ) ||
    !each(
      h - 1,
      (cut) =>
        !each(
          w,
          (at) =>
            has(x + at, y + cut, "bottom") && has(x + at, y + cut + 1, "top"),
        ),
    );
  // The largest first: the lines between the cells of one item can look like the frame of a smaller one
  const sizes = MAX_HEIGHTS.flatMap((highest, w) =>
    Array.from({ length: highest }, (_, at) => ({ w, h: at + 1 })),
  ).sort((a, b) => b.w * b.h - a.w * a.h);
  const taken = new Set<number>();
  const found: ItemPlace[] = [];
  for (const { w, h } of sizes) {
    for (let y = 0; y + h <= rows; y++) {
      for (let x = 0; x + w <= columns; x++) {
        const cells = Array.from(
          { length: w * h },
          (_, at) => (y + Math.floor(at / w)) * columns + x + (at % w),
        );
        if (cells.some((cell) => taken.has(cell))) continue;
        const place = { x, y, w, h };
        if (!isFramed(place) || isDivided(place)) continue;
        found.push(place);
        for (const cell of cells) taken.add(cell);
      }
    }
  }
  return found;
}
