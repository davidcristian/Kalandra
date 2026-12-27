/** Finds the black bar on the left of the game's picture, which the game draws when it does not fill its window. */

import type { GameFrame } from "@/web/screen-reading/game-frame";
import type { FrameMapping } from "./stash-grid";

/** The highest channel of a black pixel. The empty cells of a stash tab are at about 8, but their grid lines at 60 or more. */
const BLACK = 10;

/** Returns the width of the bar in CSS pixels of the overlay, or 0 without one. It reads the left half of the frame. */
export function leftBlackBar(frame: GameFrame, mapping: FrameMapping): number {
  const { width, height, data } = frame.read({
    width: Math.ceil(frame.size.width / 2),
    height: frame.size.height,
    scale: 1,
  });
  const start = Math.ceil(mapping.left);
  const isBlack = (x: number) => {
    for (let y = Math.ceil(mapping.top); y < height; y++) {
      const at = (y * width + x) * 4;
      if (Math.max(data[at], data[at + 1], data[at + 2]) > BLACK) return false;
    }
    return true;
  };
  let end = start;
  while (end < width && isBlack(end)) end++;
  return (end - start) / mapping.scale;
}
