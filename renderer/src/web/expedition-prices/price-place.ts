import type { ScreenRect } from "@ipc/screen-reading";

/** A row of the panel, in CSS pixels of the overlay. */
export interface RowPlace {
  left: number;
  top: number;
  width: number;
  height: number;
}

// The panel's frame right of the rows, as a share of a row's width
const FRAME_WIDTH = 0.105;
const FONT_SHARE = 0.48;
const MAX_FONT_ROW = 0.09;
/** The width of a search button, in its font size, since main needs its place before the page draws it. */
const BUTTON_EM = 9;

/** Returns where the price of a row is, right of the panel, and its font size. */
export function pricePlace(row: RowPlace) {
  return {
    left: row.left + row.width * (1 + FRAME_WIDTH),
    top: row.top,
    height: row.height,
    // A wrapped row is twice as high, and its price as large as the others
    fontSize: Math.min(row.height, row.width * MAX_FONT_ROW) * FONT_SHARE,
  };
}

/** Returns the search button of a row. */
export function buttonRect(row: RowPlace): ScreenRect {
  const { left, top, height, fontSize } = pricePlace(row);
  return { x: left, y: top, width: BUTTON_EM * fontSize, height };
}
