import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import { brightness, type PanelRow } from "./panel-rows";

/** RGBA pixels that a canvas can draw. */
export interface TextImage {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

/** Where a row's reward text is, in pixels of the image. */
export interface TextBox {
  left: number;
  top: number;
  width: number;
  height: number;
  /** The mean brightness of the paper and the text in the box. */
  paper: number;
}

// The text ends a little left of the row's right edge, whose torn paper is dark in places
const EDGE_INSET = 0.005;
// Shares of the row's height without the torn paper at its top and bottom, and the lower band of a wrapped row
const LINE = { from: 0.12, to: 0.97 };
const WRAPPED_LINE = { from: 0.54, to: 0.985 };
const INK_SHARE = 0.5;
// The runes are farther from the text than its widest space, both as shares of the window's height
const WIDEST_SPACE = 0.0105;
// Recognition fails on letters that touch the edge of the box
const PADDING = 0.006;
// White lines above and below the text, in pixels
const MARGIN = 40;
const WHITE = 255;
// The paper is a little brighter in places than its mean, and its stains are not text
const PAPER_LEVEL = 0.88;
// The game's thin strokes are gray at 1080p. This power darkens them, which took the unread rows of 98 from 9 to 2
const STROKE_POWER = 3;

/** Returns the box of the reward text in a row, which ends at the first gap wider than a space, or null without text. */
export function rewardTextBox(
  image: PixelImage,
  row: PanelRow,
  windowHeight: number,
): TextBox | null {
  const line = row.wrapped ? WRAPPED_LINE : LINE;
  const top = Math.round(row.top + row.height * line.from);
  const bottom = Math.min(
    image.height,
    Math.round(row.top + row.height * line.to),
  );
  const rowRight = Math.min(image.width, row.left + row.width);
  const right = rowRight - Math.round(EDGE_INSET * windowHeight);
  let sum = 0;
  let count = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = row.left; x < right; x += 4) {
      sum += brightness(image, x, y);
      count++;
    }
  }
  const paper = sum / count;
  const ink = paper * INK_SHARE;
  const hasInk = (x: number) => {
    for (let y = top; y < bottom; y++) {
      if (brightness(image, x, y) < ink) return true;
    }
    return false;
  };
  let first = -1;
  let last = -1;
  for (let x = right - 1; x >= row.left; x--) {
    if (hasInk(x)) {
      if (last === -1) last = x;
      first = x;
    } else if (first !== -1 && first - x > WIDEST_SPACE * windowHeight) {
      break;
    }
  }
  if (first === -1) return null;
  const padding = Math.round(PADDING * windowHeight);
  const left = Math.max(row.left, first - padding);
  return {
    left,
    top,
    width: Math.min(rowRight, last + 1 + padding) - left,
    height: bottom - top,
    paper,
  };
}

/**
 * Returns the pixels in the boxes alone, in gray on white, with the paper turned white too, and the line of `image`
 * that the returned image starts at.
 */
export function textOnlyImage(
  image: PixelImage,
  boxes: readonly TextBox[],
): { image: TextImage; top: number } {
  const start = Math.min(...boxes.map((box) => box.top)) - MARGIN;
  const end = Math.max(...boxes.map((box) => box.top + box.height)) + MARGIN;
  const { width } = image;
  const height = end - start;
  const data = new Uint8ClampedArray(width * height * 4).fill(WHITE);
  for (const box of boxes) {
    for (let y = box.top; y < box.top + box.height; y++) {
      for (let x = box.left; x < box.left + box.width; x++) {
        const share = brightness(image, x, y) / (box.paper * PAPER_LEVEL);
        const i = ((y - start) * width + x) * 4;
        data.fill(Math.min(1, share) ** STROKE_POWER * WHITE, i, i + 3);
      }
    }
  }
  return { image: { width, height, data }, top: start };
}
