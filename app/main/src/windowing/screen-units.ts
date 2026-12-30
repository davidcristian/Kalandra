/** Converts places between the pixels of the screen and DIPs. Electron has its functions for a rectangle only on Windows. */

import { type BrowserWindow, type Rectangle, screen } from "electron";

/** Returns an area in DIPs, by the scale of the display that `window` is on, or that the area is on without one. */
export function toDips(
  window: BrowserWindow | null,
  pixels: Rectangle,
): Rectangle {
  if (process.platform === "win32") {
    return screen.screenToDipRect(window, pixels);
  }
  if (process.platform !== "linux") return pixels;
  const { x, y } = screen.screenToDipPoint({ x: pixels.x, y: pixels.y });
  const { scaleFactor } = screen.getDisplayNearestPoint({ x, y });
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(pixels.width / scaleFactor),
    height: Math.round(pixels.height / scaleFactor),
  };
}

/** Returns an area in the pixels that the input hook gives for the mouse. */
export function toHookPixels(dips: Rectangle): Rectangle {
  if (process.platform === "win32") return screen.dipToScreenRect(null, dips);
  if (process.platform !== "linux") return dips;
  const { x, y } = screen.dipToScreenPoint({ x: dips.x, y: dips.y });
  const { scaleFactor } = screen.getDisplayNearestPoint({
    x: dips.x,
    y: dips.y,
  });
  return {
    x,
    y,
    width: dips.width * scaleFactor,
    height: dips.height * scaleFactor,
  };
}
