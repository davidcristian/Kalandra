/** Places the grid of the Favours window of a Ritual, whose cells are those of a normal tab. */

import type { Grid, Viewport } from "./stash-grid";

/** The cells of the window. */
export const RITUAL_SIZE = { columns: 12, rows: 10 };

/** One place of the window: the layout of the game's interface, and the side of the screen it is placed from. */
export interface RitualPlace {
  controller: boolean;
  /** Whether it is placed from the middle of the screen. That is the same place on a 16:9 screen. */
  fromMiddle: boolean;
}

export const RITUAL_PLACES: readonly RitualPlace[] = [
  { controller: false, fromMiddle: true },
  { controller: true, fromMiddle: true },
  { controller: false, fromMiddle: false },
  { controller: true, fromMiddle: false },
];

// As shares of the window's height, from two 2000 x 1124 screenshots
const CELL = 54.84 / 1124;
const KEYBOARD = { left: 319.6 / 1124, top: 278 / 1124 };
const CONTROLLER = { left: 233 / 1124, top: 321.6 / 1124 };
/** The middle of a 16:9 screen, in heights. */
const MIDDLE = 8 / 9;

/** Returns the window's grid in CSS pixels of the overlay, which covers the game window's client area. */
export function ritualGrid(
  { width, height }: Viewport,
  { controller, fromMiddle }: RitualPlace,
): Grid {
  const { left, top } = controller ? CONTROLLER : KEYBOARD;
  return {
    left: fromMiddle ? width / 2 - (MIDDLE - left) * height : left * height,
    top: top * height,
    cell: CELL * height,
  };
}
