import type { StashListing } from "./stash-listings";

// The grid of a normal tab in a folder as fractions of the game window's height: the left edge and the cell from a
// 3840 x 2160 screenshot of the stash, the top from a 1920 x 1080 one with the overlay's marks in it (stash-detection.md)
export const GRID_LEFT = 17 / 1080;
export const GRID_TOP = 161 / 1080;
export const GRID_CELL = 52.5 / 1080;
/** The height of the row of a folder's tabs, which moves the grid down, from two 2560 x 1440 screenshots. */
export const FOLDER_ROW = 47 / 1440;

// The same with the controller layout, from two 2560 x 1440 screenshots of a quad tab
const CONTROLLER_LEFT = 311 / 1440;
const CONTROLLER_TOP = 229 / 1440;
const CONTROLLER_CELL = 72 / 1440;
const CONTROLLER_FOLDER_ROW = 5 / 1440;
/** The share of the width beyond 16:9 that this layout moves right by, from one screenshot of a 3838 x 2091 game. */
const CONTROLLER_SHIFT = 0.43;

/** The cells on each side of a normal tab and of a quad tab, which has the same size. */
export const NORMAL_SIDE = 12;
export const QUAD_SIDE = 24;

/** What places a tab's grid: its kind, whether it is in a folder, and whether the game shows its controller layout. */
export interface TabLayout {
  quad: boolean;
  folder: boolean;
  controller: boolean;
}

/** The places a grid can be at, for either kind of tab. */
export const GRID_PLACES: readonly Omit<TabLayout, "quad">[] = [
  { controller: false, folder: true },
  { controller: false, folder: false },
  { controller: true, folder: true },
  { controller: true, folder: false },
];

export type GridUnit = "px" | "%";

/** The user's correction of the grid: pixels of the game window, or percent of its height. */
export interface GridCorrection {
  unit: GridUnit;
  left: number;
  top: number;
  cell: number;
}

/** The top left corner of a stash grid and the size of one of its cells. */
export interface Grid {
  left: number;
  top: number;
  cell: number;
}

/** The number of cells of a grid. */
export interface GridSize {
  columns: number;
  rows: number;
}

export interface Size {
  width: number;
  height: number;
}

/** The overlay window's size in CSS pixels, and its device pixels per CSS pixel. */
export interface Viewport extends Size {
  dpr: number;
}

/** Where the overlay's CSS pixels are in a captured frame: x in the frame is `left + x * scale`. */
export interface FrameMapping {
  left: number;
  top: number;
  scale: number;
}

export function sideOf(quad: boolean): number {
  return quad ? QUAD_SIDE : NORMAL_SIDE;
}

/** Returns the number of cells of a tab. */
export function tabSize(quad: boolean): GridSize {
  return { columns: sideOf(quad), rows: sideOf(quad) };
}

/** Returns whether a listing needs a quad tab: one of its cells is past the 12th column or row. */
export function needsQuad(
  listings: ReadonlyArray<Pick<StashListing, "x" | "y" | "w" | "h">>,
): boolean {
  return listings.some(
    (listing) =>
      listing.x + listing.w > NORMAL_SIDE ||
      listing.y + listing.h > NORMAL_SIDE,
  );
}

/** Returns how much lower the grid of a tab in a folder is, in cells of a normal tab. */
export function folderCells(controller: boolean): number {
  return controller
    ? CONTROLLER_FOLDER_ROW / CONTROLLER_CELL
    : FOLDER_ROW / GRID_CELL;
}

/**
 * Returns the tab's grid in CSS pixels of the overlay, which covers the game window's client area. `blackBar` is the
 * width of the black bar on the left of the game's picture.
 */
export function stashGrid(
  view: Viewport,
  layout: TabLayout,
  correction: GridCorrection,
  blackBar = 0,
): Grid {
  const toCss = (value: number) => {
    const amount = Number.isFinite(value) ? value : 0;
    return correction.unit === "%"
      ? (view.height * amount) / 100
      : amount / view.dpr;
  };
  const pictureWidth = view.width - 2 * blackBar;
  const widerBy = pictureWidth / view.height - 16 / 9;
  const place = layout.controller
    ? {
        left: CONTROLLER_LEFT + CONTROLLER_SHIFT * widerBy,
        top: CONTROLLER_TOP,
        cell: CONTROLLER_CELL,
        row: CONTROLLER_FOLDER_ROW,
      }
    : { left: GRID_LEFT, top: GRID_TOP, cell: GRID_CELL, row: FOLDER_ROW };
  const cell = Math.max(1, view.height * place.cell + toCss(correction.cell));
  return {
    left: blackBar + view.height * place.left + toCss(correction.left),
    top:
      view.height * (layout.folder ? place.top : place.top - place.row) +
      toCss(correction.top),
    cell: layout.quad ? cell / 2 : cell,
  };
}

/**
 * Returns where the overlay is in a frame of the game window. The frame of a windowed game also has its title bar
 * and borders, and a frame smaller than the window is scaled down.
 */
export function frameMapping(frame: Size, view: Viewport): FrameMapping {
  const client = {
    width: view.width * view.dpr,
    height: view.height * view.dpr,
  };
  const shrink = Math.min(
    1,
    frame.width / client.width,
    frame.height / client.height,
  );
  const border = Math.max(0, (frame.width - client.width * shrink) / 2);
  return {
    left: border,
    top: Math.max(0, frame.height - client.height * shrink - border),
    scale: view.dpr * shrink,
  };
}

/** Returns a grid of the overlay's CSS pixels in the pixels of a frame. */
export function gridInFrame(grid: Grid, mapping: FrameMapping): Grid {
  return {
    left: mapping.left + grid.left * mapping.scale,
    top: mapping.top + grid.top * mapping.scale,
    cell: grid.cell * mapping.scale,
  };
}

/** Returns a grid in an image that is `scale` times the size of the one it was in. */
export function scaleGrid(grid: Grid, scale: number): Grid {
  return {
    left: grid.left * scale,
    top: grid.top * scale,
    cell: grid.cell * scale,
  };
}

// The width of a quad tab's cell, in pixels, in the image that the capture reads from a frame. Scaling without
// smoothing keeps or drops whole grid lines, so a sample needs 3 pixels or more between it and the line
export const SAMPLE_CELL = 32;

/**
 * Returns the part of a frame to read, from its top left corner to the far corner of the grid, and the scale to read
 * it at, which keeps a quad tab's cell `SAMPLE_CELL` pixels wide or at its size in the frame.
 */
export function sampleArea(
  frame: Size,
  normal: Grid,
): Size & { scale: number } {
  const span = normal.cell * NORMAL_SIDE;
  const fit = (end: number, limit: number) =>
    Math.max(1, Math.min(limit, Math.ceil(end)));
  return {
    width: fit(normal.left + span, frame.width),
    height: fit(normal.top + span, frame.height),
    scale: Math.min(1, SAMPLE_CELL / (normal.cell / 2)),
  };
}
