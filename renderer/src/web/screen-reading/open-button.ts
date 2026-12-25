import type { ReadingButton } from "@ipc/screen-reading";
import { OPEN_BUTTON } from "@ipc/screen-reading";
import type { Viewport } from "@/web/stash-prices/stash-grid";

// As shares of the window's height: the experience bar ends 0.016 above the bottom
const BOTTOM = 0.024;
const SIDE = 0.028;
// From the middle: the counter of the Ritual tribute there reaches 0.055 to each side
const FROM_MIDDLE = 0.066;

/**
 * Returns the place of the button that reads the game window, above the experience bar, left or right of the Ritual
 * tribute in its middle.
 */
export function openButton(
  { width, height }: Viewport,
  onRight: boolean,
): ReadingButton {
  const side = SIDE * height;
  const distance = FROM_MIDDLE * height;
  return {
    id: OPEN_BUTTON,
    x: width / 2 + (onRight ? distance : -distance - side),
    y: height * (1 - BOTTOM) - side,
    width: side,
    height: side,
  };
}
