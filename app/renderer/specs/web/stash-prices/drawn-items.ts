import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import type { ItemPlace } from "@/web/stash-prices/picture-items";
import type { Grid } from "@/web/stash-prices/stash-grid";

// The colors and places of a deferred item in a screenshot, in cells from the edge of the item
const GAP = { end: 0.035, color: [28, 12, 4] };
const FRAME = { end: 0.095, color: [106, 86, 58] };
const LARGE_ART = [92, 74, 60];
const STACK = { from: 0.1, to: 0.3, color: [190, 190, 195] };
const BADGE = { size: 0.36, color: [187, 170, 120] };

/** Returns the picture with deferred items at the places, whose large art leaves none of the background. */
export function drawDeferred(
  image: PixelImage,
  grid: Grid,
  places: readonly ItemPlace[],
): PixelImage {
  const data = new Uint8ClampedArray(image.data);
  for (const { x, y, w, h } of places) {
    const left = grid.left + x * grid.cell;
    const top = grid.top + y * grid.cell;
    const [right, bottom] = [left + w * grid.cell, top + h * grid.cell];
    for (let row = Math.ceil(top); row < bottom; row++) {
      for (let column = Math.ceil(left); column < right; column++) {
        const fromLeft = (column - left) / grid.cell;
        const fromTop = (row - top) / grid.cell;
        const [fromRight, fromBottom] = [w - fromLeft, h - fromTop];
        const deep = Math.min(fromLeft, fromTop, fromRight, fromBottom);
        const isStack = [fromLeft, fromTop].every(
          (from) => from >= STACK.from && from <= STACK.to,
        );
        const isBadge = Math.max(fromRight, fromBottom) <= BADGE.size;
        const color =
          deep < GAP.end
            ? GAP.color
            : deep < FRAME.end
              ? FRAME.color
              : isStack
                ? STACK.color
                : isBadge
                  ? BADGE.color
                  : LARGE_ART;
        data.set(color, (row * image.width + column) * 4);
      }
    }
  }
  return { ...image, data };
}

/** The gray one is that of a deferred item which costs too much tribute, whose frame and art hide the blue. */
const BACKGROUNDS = { red: [60, 4, 5], blue: [4, 4, 42], gray: [58, 58, 58] };
const ART = [120, 118, 112];
/** How far the background is from the edge of the item, in cells: the line is there. */
const LINE = 0.03;

export interface DrawnItem extends ItemPlace {
  background: keyof typeof BACKGROUNDS;
  /** The left, top, right and bottom of each part of the art, in cells from the corner of the item. */
  art: Array<[number, number, number, number]>;
}

/** Returns the picture with items at the places, without the ornaments that the game draws in the corners of some. */
export function drawItems(
  image: PixelImage,
  grid: Grid,
  items: readonly DrawnItem[],
): PixelImage {
  const data = new Uint8ClampedArray(image.data);
  for (const { x, y, w, h, background, art } of items) {
    const fill = (
      [left, top, right, bottom]: DrawnItem["art"][number],
      color: number[],
    ) => {
      const column = (cells: number) =>
        Math.round(grid.left + (x + cells) * grid.cell);
      const row = (cells: number) =>
        Math.round(grid.top + (y + cells) * grid.cell);
      for (let down = row(top); down < row(bottom); down++) {
        for (let across = column(left); across < column(right); across++) {
          data.set(color, (down * image.width + across) * 4);
        }
      }
    };
    fill([LINE, LINE, w - LINE, h - LINE], BACKGROUNDS[background]);
    for (const part of art) fill(part, ART);
  }
  return { ...image, data };
}
