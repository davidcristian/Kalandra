import { describe, expect, it } from "vitest";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import { findItems, type ItemPlace } from "@/web/stash-prices/picture-items";
import { realFullTab, realQuadItems, realTab } from "./grid-captures";

const text = (items: ItemPlace[]) =>
  items.map(({ x, y, w, h }) => `${x},${y} ${w}x${h}`);

/** Returns the picture as a video frame has it: each pixel keeps its brightness and gets the color of its 2 x 2 block. */
function mixColors(image: PixelImage, right: number, down: number): PixelImage {
  const { width, height } = image;
  const at = (x: number, y: number) => (y * width + x) * 4;
  const light = (red: number, green: number, blue: number) =>
    0.2126 * red + 0.7152 * green + 0.0722 * blue;
  const blocks = new Map<string, number[]>();
  const blockOf = (x: number, y: number) =>
    `${Math.floor((x + right) / 2)},${Math.floor((y + down) / 2)}`;
  const each = (visit: (x: number, y: number) => void) => {
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) visit(x, y);
  };
  each((x, y) => {
    const sums = blocks.get(blockOf(x, y)) ?? [0, 0, 0, 0];
    [0, 1, 2].forEach((c) => (sums[c] += image.data[at(x, y) + c]));
    sums[3] += 1;
    blocks.set(blockOf(x, y), sums);
  });
  const data = new Uint8ClampedArray(image.data);
  each((x, y) => {
    const [red, green, blue] = image.data.subarray(at(x, y), at(x, y) + 3);
    const [r, g, b, count] = blocks.get(blockOf(x, y)) ?? [0, 0, 0, 1];
    const mixed = [r, g, b].map((sum) => sum / count);
    const brighter =
      light(red, green, blue) - light(mixed[0], mixed[1], mixed[2]);
    data.set(
      mixed.map((value) => value + brighter),
      at(x, y),
    );
  });
  return { width, height, data };
}

describe("findItems", () => {
  it("finds the items in the rows of a real full tab that the crop shows whole, the large ones as one", () => {
    const { image, gridOf } = realFullTab();
    const grid = gridOf({ quad: false, folder: true, controller: false });
    const items = findItems(image, grid, false).filter(
      ({ x, y }) => x < 6 && y > 5,
    );

    expect(text(items)).toEqual([
      // The first is the end of a thin wand, whose art touches none of its inner lines
      ...["0,6 1x1", "1,6 1x1", "2,6 1x1", "5,6 1x1"],
      ...["0,7 1x1", "1,7 1x1", "2,7 1x1", "5,7 1x1"],
      ...["0,8 1x1", "1,8 1x1", "2,8 1x1", "3,8 2x2", "5,8 1x1"],
      ...["0,9 1x1", "1,9 1x1", "2,9 1x1", "5,9 1x1"],
      ...["0,10 1x1", "1,10 1x1", "2,10 1x1", "3,10 1x1", "4,10 2x2"],
      ...["0,11 1x1", "1,11 1x1", "2,11 2x1"],
    ]);
  });

  const QUAD_ITEMS = [
    "17,3 2x2",
    "14,4 2x3",
    "16,4 1x1",
    "16,5 1x1",
    "17,5 2x2",
    "15,7 2x4",
  ];

  it.each([
    [0, 0],
    [1.5, -1.5],
    [-1, 1],
    [-1.5, 0.7],
  ])(
    "finds the items of a real quad tab with the grid %s, %s pixels beside its lines",
    (right, down) => {
      const { image, grid } = realQuadItems();
      const beside = {
        ...grid,
        left: grid.left + right,
        top: grid.top + down,
      };

      expect(text(findItems(image, beside, true))).toEqual(QUAD_ITEMS);
    },
  );

  it.each([
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ])(
    "finds them in a captured picture, which mixes the color of 2 x 2 pixels from %s, %s",
    (right, down) => {
      const { image, grid } = realQuadItems();

      const captured = mixColors(image, right, down);
      expect(text(findItems(captured, grid, true))).toEqual(QUAD_ITEMS);
    },
  );

  it("finds the item under the mouse by its green background", () => {
    const { image, grid } = realQuadItems();
    // The amulet's cell, with the green of a hovered item in a screenshot in place of its navy
    for (let y = 105; y < 140; y++) {
      for (let x = 105; x < 140; x++) {
        const at = (y * image.width + x) * 4;
        const [red, green, blue] = image.data.subarray(at, at + 3);
        if (blue - Math.max(red, green) >= 18) {
          image.data.set([2, 29, 2], at);
        }
      }
    }

    expect(text(findItems(image, grid, true))).toEqual(QUAD_ITEMS);
  });

  it("finds none in an empty tab", () => {
    const tab = { quad: false, folder: true, controller: false };
    const { image, gridOf } = realTab(tab);

    expect(findItems(image, gridOf(tab), false)).toEqual([]);
  });

  it("makes no item larger than the game has", () => {
    const cell = 32;
    const width = 24 * cell;
    const data = new Uint8ClampedArray(width * width * 4);
    // Three cells in a row, with one bright line through all of them
    for (let y = 0; y < width; y++) {
      for (let x = 0; x < width; x++) {
        const isItem = y < cell && x < 3 * cell;
        const isArt = isItem && y >= 12 && y < 20;
        data.set(
          isArt ? [90, 90, 90, 255] : isItem ? [4, 4, 42, 255] : [8, 8, 8, 255],
          (y * width + x) * 4,
        );
      }
    }
    const image = { width, height: width, data };

    expect(text(findItems(image, { left: 0, top: 0, cell }, true))).toEqual([
      "0,0 2x1",
      "2,0 1x1",
    ]);
  });
});
