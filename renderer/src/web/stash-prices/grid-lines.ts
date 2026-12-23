/** Reads which stash grid a frame shows from the lines between its cells: a quad tab has them at half the distance. */

import { type PixelImage, pixelKind } from "./cell-classifier";
import {
  type Grid,
  GRID_PLACES,
  QUAD_SIDE,
  type TabLayout,
} from "./stash-grid";

/** Where a line is read along the side of a quad tab's cell, away from the lines that cross it. */
const ALONG = [0.15, 0.3, 0.7, 0.85];
/** How far beside a line the cells are read, and how far from its place a line can be, in cells of a quad tab. */
const BESIDE = 0.15;
const TOLERANCE = 0.08;
/** How much brighter than the cells beside it a line is, as every one in screenshots of the layouts is. */
const MIN_CONTRAST = 10;
/** The sides of cells that must be readable for a result. */
const MIN_SIDES = 12;
/** The least share of the sides with a line where the grid has one, since scaling a frame drops some, and the most elsewhere. */
const MIN_LINES = 0.5;
const MAX_NO_LINES = 0.2;
/** The least share of the vertical lines: a wrong place can have most horizontal lines, but then none of these. */
const MIN_ACROSS = 0.15;

type Axis = "across" | "down";

interface LineCount {
  sides: number;
  lines: number;
}

/** Returns whether a side of a quad tab's cell has a line, or null when item art or something else covers it. */
function hasLine(
  image: PixelImage,
  grid: Grid,
  axis: Axis,
  line: number,
  cell: number,
): boolean | null {
  const byColumn = axis === "across";
  const lineStart = byColumn ? grid.left : grid.top;
  const cellStart = byColumn ? grid.top : grid.left;
  /** Returns the mean brightness along the side, `offset` cells beside it, or null when a pixel of a cell is of neither an item's background nor an empty cell. */
  const brightness = (offset: number, isCell: boolean): number | null => {
    const place = Math.floor(lineStart + (line + offset) * grid.cell);
    let sum = 0;
    for (const along of ALONG) {
      const other = Math.floor(cellStart + (cell + along) * grid.cell);
      const x = byColumn ? place : other;
      const y = byColumn ? other : place;
      if (x < 0 || y < 0 || x >= image.width || y >= image.height) return null;
      const at = (y * image.width + x) * 4;
      const [red, green, blue] = [0, 1, 2].map((c) => image.data[at + c]);
      if (isCell && pixelKind(red, green, blue) === "other") return null;
      sum += (red + green + blue) / 3;
    }
    return sum / ALONG.length;
  };
  const before = brightness(-BESIDE, true);
  const after = brightness(BESIDE, true);
  if (before === null || after === null) return null;
  const reach = Math.max(1, Math.round(TOLERANCE * grid.cell));
  let brightest = 0;
  for (let pixel = -reach; pixel <= reach; pixel++) {
    brightest = Math.max(brightest, brightness(pixel / grid.cell, false) ?? 0);
  }
  return brightest - Math.max(before, after) >= MIN_CONTRAST;
}

/** Counts the lines of a quad tab's grid that a normal tab also has (`half` false), or those between them. */
function countLines(
  image: PixelImage,
  grid: Grid,
  axis: Axis,
  half: boolean,
): LineCount {
  const count = { sides: 0, lines: 0 };
  for (let line = half ? 1 : 2; line < QUAD_SIDE; line += 2) {
    for (let cell = 0; cell < QUAD_SIDE; cell++) {
      const found = hasLine(image, grid, axis, line, cell);
      if (found === null) continue;
      count.sides += 1;
      if (found) count.lines += 1;
    }
  }
  return count;
}

/**
 * Returns the layout of the grid that a frame shows, for any normal or quad tab, empty and full ones too: the
 * game draws the lines over an item's background. Returns null without a grid in one of its places, when item art covers
 * most sides, or with lines that fit no layout.
 */
export function readGridLayout(
  image: PixelImage,
  gridOf: (layout: TabLayout) => Grid,
): TabLayout | null {
  const shareOf = (grid: Grid, axis: Axis, half: boolean) => {
    const { sides, lines } = countLines(image, grid, axis, half);
    return sides < MIN_SIDES ? null : lines / sides;
  };
  // With HDR on, the lines are bright enough to fit both places of the controller layout, so the best fit counts
  const best = GRID_PLACES.map((place) => {
    const grid = gridOf({ quad: true, ...place });
    const down = shareOf(grid, "down", false) ?? 0;
    const across = shareOf(grid, "across", false) ?? 0;
    const fits = down >= MIN_LINES && across >= MIN_ACROSS;
    return { place, grid, share: fits ? down + across : 0 };
  }).reduce((most, other) => (other.share > most.share ? other : most));
  if (best.share === 0) return null;
  // A grid half a cell to the side finds a normal tab's lines between its own in one direction only
  const between = (["across", "down"] as const)
    .map((axis) => shareOf(best.grid, axis, true))
    .filter((share) => share !== null);
  if (between.length === 0) return null;
  if (between.every((share) => share >= MIN_LINES)) {
    return { quad: true, ...best.place };
  }
  return between.every((share) => share <= MAX_NO_LINES)
    ? { quad: false, ...best.place }
    : null;
}
