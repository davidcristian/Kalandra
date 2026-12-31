/** Says how unlikely it is that a place of a Ritual is one item, from what the picture has in and around it. */

import { type CellState, kindAt, type PixelImage } from "./cell-classifier";
import { cornerLikeness } from "./corner-marks";
import {
  colorAt,
  countCrossings,
  isArtAt,
  type ItemPlace,
  MIN_WIDE_CROSSINGS,
} from "./picture-items";
import type { Grid, GridSize } from "./stash-grid";

/**
 * What each sign against a place costs. With these, 98% of the items were right in windows packed at random from the
 * items of nine real pictures.
 */
const COST = {
  /** Each item, so that a few whole items win over many parts. */
  item: 1.5,
  /** Each place where art crosses the outline, up to `MOST_CROSSINGS` for one side of a cell. */
  crossing: 0.3,
  /** A line through the item that no art crosses. One in five lines through real items is such a line. */
  gap: 3,
  /** Art that is not in the middle, for each cell that it is away from there. */
  offCenter: 14,
  /** An item without art. */
  noArt: 12,
  /** Cells with backgrounds of different colors. */
  mixed: 10,
  /** The ornaments of the first and the last corner, together and each alone, a sign for the place. */
  ornaments: -10,
  corner: -5,
};
const MOST_CROSSINGS = 8;
/** How many crossings of a line through an item leave no gap. */
const ENOUGH_CROSSINGS = 4;
/** How far the middle of the art can be from the middle of the item, in cells. */
const CENTERED = 0.08;

/** The samples of a cell in each direction, without those at its edge, where the lines are. */
const SAMPLES = 32;
const EDGE = 0.06;
const MIN_ART = 20;
/** The part of the art that is left out at each end of it, such as a few bright pixels. */
const STRAY = 0.005;

/** Where the background of a cell is read, in both directions. */
const NEAR_CORNERS = [0.1, 0.14, 0.86, 0.9];
const MIN_BACKGROUND = 6;

/** How many samples of a cell are art, in each column and in each row of them. */
interface Art {
  columns: number[];
  rows: number[];
}

function readArt(image: PixelImage, grid: Grid, x: number, y: number): Art {
  const columns = new Array<number>(SAMPLES).fill(0);
  const rows = new Array<number>(SAMPLES).fill(0);
  const inside = Array.from({ length: SAMPLES }, (_, at) => at).filter((at) => {
    const from = (at + 0.5) / SAMPLES;
    return from >= EDGE && from <= 1 - EDGE;
  });
  for (const row of inside) {
    for (const column of inside) {
      const left = grid.left + (x + (column + 0.5) / SAMPLES) * grid.cell;
      const top = grid.top + (y + (row + 0.5) / SAMPLES) * grid.cell;
      if (!isArtAt(image, left, top)) continue;
      columns[column] += 1;
      rows[row] += 1;
    }
  }
  return { columns, rows };
}

const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);

/** Returns how far the middle of the art is from the middle of its samples, in cells. */
function offCenter(counts: readonly number[]): number {
  const stray = Math.max(1, sum(counts) * STRAY);
  const firstOf = (values: readonly number[]) => {
    let passed = 0;
    return values.findIndex((value) => (passed += value) >= stray);
  };
  const before = firstOf(counts);
  const after = firstOf([...counts].reverse());
  return Math.abs(before - after) / 2 / SAMPLES;
}

/** Returns the color of a cell's background, or null when it does not show or art hides which one it is. */
function readBackground(
  image: PixelImage,
  grid: Grid,
  x: number,
  y: number,
): number | null {
  const strongest = NEAR_CORNERS.flatMap((right) =>
    NEAR_CORNERS.flatMap((down) => {
      const left = grid.left + (x + right) * grid.cell;
      const top = grid.top + (y + down) * grid.cell;
      const color = colorAt(image, left, top);
      return kindAt(image, left, top) === "item"
        ? [color.indexOf(Math.max(...color))]
        : [];
    }),
  );
  const isOne = new Set(strongest).size === 1;
  return isOne && strongest.length >= MIN_BACKGROUND ? strongest[0] : null;
}

/** Returns a function that gives the cost of a place: the higher, the less likely it is one item. */
export function createPlaceCost(
  image: PixelImage,
  grid: Grid,
  states: readonly CellState[],
  { columns, rows }: GridSize,
): (place: ItemPlace) => number {
  const perCell = <T>(read: (x: number, y: number) => T) => {
    const known = new Map<number, T>();
    return (x: number, y: number): T => {
      const index = y * columns + x;
      if (!known.has(index)) known.set(index, read(x, y));
      return known.get(index) as T;
    };
  };
  const isItem = (x: number, y: number) =>
    x < columns && y < rows && states[y * columns + x] !== "empty";
  const crossings = (down: boolean) =>
    perCell((x, y) =>
      isItem(x, y) && isItem(down ? x : x + 1, down ? y + 1 : y)
        ? countCrossings(image, grid, { x, y }, down)
        : 0,
    );
  const [right, under] = [crossings(false), crossings(true)];
  const art = perCell((x, y) => readArt(image, grid, x, y));
  const background = perCell((x, y) => readBackground(image, grid, x, y));
  const ornament = (corner: "topLeft" | "bottomRight") =>
    perCell((x, y) => {
      const like = cornerLikeness(image, grid, { x, y }, corner);
      return Math.min(1, Math.max(0, (like - 0.5) / 0.4));
    });
  const [first, last] = [ornament("topLeft"), ornament("bottomRight")];

  return ({ x, y, w, h }) => {
    const across = Array.from({ length: w }, (_, at) => x + at);
    const down = Array.from({ length: h }, (_, at) => y + at);
    const outline = [
      ...down.flatMap((row) => [
        x > 0 ? right(x - 1, row) : 0,
        right(x + w - 1, row),
      ]),
      ...across.flatMap((column) => [
        y > 0 ? under(column, y - 1) : 0,
        under(column, y + h - 1),
      ]),
    ].map((count) => Math.min(MOST_CROSSINGS, count));

    const gap = (count: number) => 1 - Math.min(1, count / ENOUGH_CROSSINGS);
    const gaps = down
      .slice(1)
      .map((row) => gap(sum(across.map((column) => under(column, row - 1)))));
    if (w === 2 && h === 1) {
      gaps.push(right(x, y) < MIN_WIDE_CROSSINGS ? 2 : 0);
    } else if (w === 2) {
      gaps.push(gap(sum(down.map((row) => right(x, row)))));
    }

    const inColumns = across.flatMap((column) =>
      Array.from({ length: SAMPLES }, (_, at) =>
        sum(down.map((row) => art(column, row).columns[at])),
      ),
    );
    const inRows = down.flatMap((row) =>
      Array.from({ length: SAMPLES }, (_, at) =>
        sum(across.map((column) => art(column, row).rows[at])),
      ),
    );
    const away = [inColumns, inRows].map((counts) =>
      Math.max(0, offCenter(counts) - CENTERED),
    );
    const backgrounds = across
      .flatMap((column) => down.map((row) => background(column, row)))
      .filter((color) => color !== null);

    return (
      COST.item +
      COST.crossing * sum(outline) +
      COST.gap * sum(gaps) +
      (sum(inRows) < MIN_ART ? COST.noArt : COST.offCenter * sum(away)) +
      (new Set(backgrounds).size > 1 ? COST.mixed : 0) +
      COST.ornaments * first(x, y) * last(x + w - 1, y + h - 1) +
      COST.corner * (first(x, y) + last(x + w - 1, y + h - 1))
    );
  };
}
