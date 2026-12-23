import type { ReadingButton } from "@ipc/screen-reading";
import { OPEN_BUTTON } from "@ipc/screen-reading";
import type { Viewport } from "@/web/stash-prices/stash-grid";

// As shares of the window's height: the experience bar ends 0.016 above the bottom
const BOTTOM = 0.024;
const SIDE = 0.028;

/** Returns the place of the button that reads the game window, in the middle above the experience bar. */
export function openButton({ width, height }: Viewport): ReadingButton {
  const side = SIDE * height;
  return {
    id: OPEN_BUTTON,
    x: (width - side) / 2,
    y: height * (1 - BOTTOM) - side,
    width: side,
    height: side,
  };
}
