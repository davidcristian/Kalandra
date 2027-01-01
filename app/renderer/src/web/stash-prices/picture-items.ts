/** Finds the items of a stash tab in a picture of it, by their backgrounds and by the art that crosses the grid. */

import {
  type CellState,
  classifyCells,
  kindAt,
  type PixelImage,
} from "./cell-classifier";
import type { Grid, GridSize } from "./stash-grid";

/** The cells of an item: its top left one, and its size. */
export interface ItemPlace {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The largest height of an item for each width, in cells. */
export const MAX_HEIGHTS = [0, 4, 4];

/** Where the two sides of a line are read, in cells: art on all of these places crosses the line. */
const BESIDE = [0.03, 0.06, 0.09];
const FIRST = 0.06;
const LAST = 0.94;
const STEP = 1 / 32;

/** How far the lines can be from their place, in cells, and where along a cell they are looked for, away from its art. */
const DRIFT = 0.08;
const ALONG = [0.1, 0.2, 0.8, 0.9];
/**
 * The least brightness of art. A captured picture has the color of each pixel mixed with that of its neighbors, so the
 * background near art loses its blue, but not its brightness: 5 for the navy one, 16 for the red and 21 for the green.
 */
const ART_BRIGHTNESS = 22;
/** The brightness that counts of a line, so that bright art does not outweigh the lines. */
const LINE_BRIGHTNESS = 60;

/**
 * The least of each color in the frame of an item that the search finds, (230, 180, 119) in a screenshot, and how much a
 * color varies along it, where the art beside it changes it.
 */
const FRAME_BRIGHTNESS = 80;
const FRAME_SPREAD = 30;
/**
 * The fewest places at which the art of an item two cells wide and one high crosses its middle: at 6 or more of a real
 * belt. The tips of two rings beside each other met at up to 3 in a brighter picture.
 */
export const MIN_WIDE_CROSSINGS = 5;

/** Returns the red, green and blue of the pixel at a place of the image. */
export function colorAt(image: PixelImage, x: number, y: number): number[] {
  const at = (Math.floor(y) * image.width + Math.floor(x)) * 4;
  return [0, 1, 2].map((c) => image.data[at + c] ?? 0);
}

/** Returns how bright the pixel at a place of the image is to the eye, from 0 to 255. */
export function lightAt(image: PixelImage, x: number, y: number): number {
  const [red, green, blue] = colorAt(image, x, y);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function isArtAt(image: PixelImage, x: number, y: number): boolean {
  return (
    lightAt(image, x, y) >= ART_BRIGHTNESS && kindAt(image, x, y) !== "item"
  );
}

/** What else the search for the lines of a grid uses, where the items have frames of their own. */
interface LineOptions {
  /** Returns whether a color is that of a frame, which is no line. */
  isFrame?: (color: number[]) => boolean;
  /** The part of the light that each 1/32 of a cell away from the place costs. */
  farCost?: number;
}

/** Returns the grid moved onto the lines of the picture: one pixel beside them, art of one item seems to touch the next. */
export function onTheLines(
  image: PixelImage,
  grid: Grid,
  { columns, rows }: GridSize,
  { isFrame = () => false, farCost = 0 }: LineOptions = {},
): Grid {
  const lineLight = (x: number, y: number) =>
    isFrame(colorAt(image, x, y))
      ? 0
      : Math.min(LINE_BRIGHTNESS, lightAt(image, x, y));
  const drift = (down: boolean) => {
    const reach = Math.ceil(DRIFT * grid.cell * 2);
    let best = { light: -1, offset: 0 };
    const [lines, cells] = down ? [rows, columns] : [columns, rows];
    for (let step = -reach; step <= reach; step++) {
      const offset = step / 2;
      let light = 0;
      for (let line = 1; line < lines; line++) {
        for (let cell = 0; cell < cells; cell++) {
          for (const along of ALONG) {
            const across = line * grid.cell + offset;
            const beside = (cell + along) * grid.cell;
            light += down
              ? lineLight(grid.left + beside, grid.top + across)
              : lineLight(grid.left + across, grid.top + beside);
          }
        }
      }
      light *= 1 - (farCost * 32 * Math.abs(offset)) / grid.cell;
      const isNearer = Math.abs(offset) < Math.abs(best.offset);
      if (light > best.light || (light === best.light && isNearer)) {
        best = { light, offset };
      }
    }
    return best.offset;
  };
  return {
    left: grid.left + drift(false),
    top: grid.top + drift(true),
    cell: grid.cell,
  };
}

/** Returns at how many places art crosses the line between a cell and the next one, to its right or under it. */
export function countCrossings(
  image: PixelImage,
  grid: Grid,
  { x, y }: { x: number; y: number },
  down: boolean,
): number {
  const isArt = (across: number, along: number) => {
    const column = grid.left + (down ? x + along : x + 1 + across) * grid.cell;
    const row = grid.top + (down ? y + 1 + across : y + along) * grid.cell;
    return isArtAt(image, column, row);
  };
  let count = 0;
  for (let along = FIRST; along <= LAST; along += STEP) {
    if (BESIDE.every((far) => isArt(-far, along) && isArt(far, along))) {
      count += 1;
    }
  }
  return count;
}

/**
 * Returns whether a line between two cells has one bright color all along it: the frame that the game draws around each
 * item that the search of the stash finds.
 */
export function hasFrame(
  image: PixelImage,
  grid: Grid,
  { x, y }: { x: number; y: number },
  down: boolean,
): boolean {
  return [-1, 0, 1].some((pixels) => {
    const colors: number[][] = [];
    for (let along = FIRST; along <= LAST; along += STEP) {
      const column =
        grid.left +
        (down ? (x + along) * grid.cell : (x + 1) * grid.cell + pixels);
      const row =
        grid.top +
        (down ? (y + 1) * grid.cell + pixels : (y + along) * grid.cell);
      colors.push(colorAt(image, column, row));
    }
    return [0, 1, 2].every((c) => {
      const values = colors.map((color) => color[c]);
      return (
        Math.min(...values) >= FRAME_BRIGHTNESS &&
        Math.max(...values) - Math.min(...values) <= FRAME_SPREAD
      );
    });
  });
}

/** Returns whether a place holds all of another, smaller one. */
function covers(big: ItemPlace, small: ItemPlace): boolean {
  return (
    big !== small &&
    big.x <= small.x &&
    big.y <= small.y &&
    big.x + big.w >= small.x + small.w &&
    big.y + big.h >= small.y + small.h
  );
}

/** Returns the smallest place that holds all the cells. */
function around(cells: ReadonlyArray<{ x: number; y: number }>): ItemPlace {
  const columns = cells.map((cell) => cell.x);
  const rows = cells.map((cell) => cell.y);
  const x = Math.min(...columns);
  const y = Math.min(...rows);
  return {
    x,
    y,
    w: Math.max(...columns) - x + 1,
    h: Math.max(...rows) - y + 1,
  };
}

/** Returns the items in a picture of a tab, row by row. */
export function findItems(
  image: PixelImage,
  placed: Grid,
  size: GridSize,
): ItemPlace[] {
  const grid = onTheLines(image, placed, size);
  const states = classifyCells(image, grid, size.columns, size.rows);
  return itemsIn(image, grid, states, size);
}

/**
 * Returns the items in the cells of a grid, row by row. An item whose art touches none of its inner lines gives a
 * place for each part, and each of them is on the item.
 */
export function itemsIn(
  image: PixelImage,
  grid: Grid,
  states: readonly CellState[],
  { columns: side, rows }: GridSize,
): ItemPlace[] {
  const cellOf = (index: number) => ({
    x: index % side,
    y: Math.floor(index / side),
  });
  // The cells of the group that each cell is in
  const groups = states.map((state, index) =>
    state === "empty" ? [] : [index],
  );

  const links = states.flatMap((_, index) => {
    const { x, y } = cellOf(index);
    const right = {
      from: index,
      to: index + 1,
      down: false,
      isIn: x + 1 < side,
    };
    const under = {
      from: index,
      to: index + side,
      down: true,
      isIn: y + 1 < rows,
    };
    return [right, under].flatMap(({ from, to, down, isIn }) => {
      if (!isIn || !groups[from].length || !groups[to].length) return [];
      if (hasFrame(image, grid, { x, y }, down)) return [];
      const strength = countCrossings(image, grid, { x, y }, down);
      return strength > 0 ? [{ from, to, strength }] : [];
    });
  });
  // The strongest first: where the art of two items meets, it does so at fewer places than inside an item
  links.sort((a, b) => b.strength - a.strength);
  for (const { from, to, strength } of links) {
    const isPair =
      to === from + 1 && groups[from].length + groups[to].length === 2;
    if (isPair && strength < MIN_WIDE_CROSSINGS) continue;
    if (groups[from] === groups[to]) continue;
    const joined = [...groups[from], ...groups[to]];
    const place = around(joined.map(cellOf));
    if (place.h > (MAX_HEIGHTS.at(place.w) ?? 0)) continue;
    // A cell of another item inside the place would be cut off from it
    const cuts = groups.some(
      (group, index) =>
        group.length > 1 &&
        !joined.includes(index) &&
        covers(place, { ...cellOf(index), w: 1, h: 1 }),
    );
    if (cuts) continue;
    for (const index of joined) groups[index] = joined;
  }

  // Something over the stash, such as an item's description, has no background of an item
  const places = [...new Set(groups)]
    .filter((group) => group.some((index) => states[index] === "filled"))
    .map((group) => around(group.map(cellOf)));
  return places
    .filter((place) => !places.some((other) => covers(other, place)))
    .sort((a, b) => a.y - b.y || a.x - b.x);
}
