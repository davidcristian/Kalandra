import { describe, expect, it } from "vitest";
import {
  findItems,
  type ItemPlace,
  itemsIn,
} from "@/web/stash-prices/picture-items";
import {
  classifyCells,
  type PixelImage,
} from "@/web/stash-prices/cell-classifier";
import { scaleGrid, tabSize } from "@/web/stash-prices/stash-grid";
import {
  realFullTab,
  realQuadItems,
  realQuadRings,
  realTab,
} from "./grid-captures";
import { drawScaled } from "./fake-capture";
import { mixColors } from "./mix-colors";

const text = (items: ItemPlace[]) =>
  items.map(({ x, y, w, h }) => `${x},${y} ${w}x${h}`);

describe("findItems", () => {
  it("finds the items in the rows of a real full tab that the crop shows whole, the large ones as one", () => {
    const { image, gridOf } = realFullTab();
    const grid = gridOf({ quad: false, folder: true, controller: false });
    const items = findItems(image, grid, tabSize(false)).filter(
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

      expect(text(findItems(image, beside, tabSize(true)))).toEqual(QUAD_ITEMS);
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
      expect(text(findItems(captured, grid, tabSize(true)))).toEqual(
        QUAD_ITEMS,
      );
    },
  );

  describe("two rings whose tips meet", () => {
    /** The rings in a brighter picture, as the app gets one from a game with HDR, at the size at which it reads a quad tab. */
    function captured(
      brighter: (value: number) => number,
      paint: (image: PixelImage) => void = () => {},
    ) {
      const { image, grid } = realQuadRings();
      paint(image);
      image.data.forEach((value, at) => {
        if (at % 4 < 3) image.data[at] = brighter(value);
      });
      const scale = 32 / grid.cell;
      const { width, height } = image;
      // The scaling leaves out one of 12 columns, which depends on the place in the picture
      return Array.from({ length: 12 }, (_, right) => {
        const moved = new Uint8ClampedArray((width + right) * height * 4);
        for (let y = 0; y < height; y++) {
          moved.set(
            image.data.subarray(y * width * 4, (y + 1) * width * 4),
            (y * (width + right) + right) * 4,
          );
        }
        const wide = { width: width + right, height, data: moved };
        return {
          image: drawScaled(mixColors(wide, 0, 0), { ...wide, scale }),
          grid: scaleGrid({ ...grid, left: grid.left + right }, scale),
        };
      });
    }

    const found = (pictures: ReturnType<typeof captured>) =>
      new Set(
        pictures.map(({ image, grid }) =>
          text(findItems(image, grid, tabSize(true))).join(" "),
        ),
      );
    const BOTH = new Set(["22,0 1x1 23,0 1x1"]);

    it.each([
      ["as in the screenshot", (value: number) => value],
      ["brighter", (value: number) => value * 1.3],
      ["much brighter", (value: number) => value * 2.2],
      ["with lighter shadows", (value: number) => 255 * (value / 255) ** 0.67],
    ])("are two items in a picture %s", (_, brighter) => {
      expect(found(captured(brighter))).toEqual(BOTH);
    });

    it("are two items also without the frames of the search", () => {
      const toLine = ({ data }: PixelImage) => {
        for (let at = 0; at < data.length; at += 4) {
          const [red, green, blue] = data.subarray(at, at + 3);
          if (red > 210 && green > 165 && blue < 125 && blue > 105) {
            data.set([44, 36, 21], at);
          }
        }
      };
      expect(found(captured((value) => value * 1.8, toLine))).toEqual(BOTH);
    });
  });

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

    expect(text(findItems(image, grid, tabSize(true)))).toEqual(QUAD_ITEMS);
  });

  it("finds none in an empty tab", () => {
    const tab = { quad: false, folder: true, controller: false };
    const { image, gridOf } = realTab(tab);

    expect(findItems(image, gridOf(tab), tabSize(false))).toEqual([]);
  });

  /** Returns the items of a tab whose first two cells hold art at `rows` of their 32, with `line` between them. */
  function pair(
    rows: [from: number, to: number],
    art: (y: number) => number[],
    line: number[] | null = null,
  ) {
    const cell = 32;
    const width = 24 * cell;
    const data = new Uint8ClampedArray(width * width * 4);
    for (let y = 0; y < width; y++) {
      for (let x = 0; x < width; x++) {
        const isItem = y < cell && x < 2 * cell;
        const color =
          isItem && line && (x === cell - 1 || x === cell)
            ? line
            : isItem && y >= rows[0] && y < rows[1] && x > 3 && x < 60
              ? art(y)
              : isItem
                ? [4, 4, 42]
                : [8, 8, 8];
        data.set([...color, 255], (y * width + x) * 4);
      }
    }
    const image = { width, height: width, data };
    const grid = { left: 0, top: 0, cell };
    const states = classifyCells(image, grid, 24);
    return text(itemsIn(image, grid, states, tabSize(true)));
  }
  const GRAY = () => [90, 90, 90];

  it("joins two cells only where more than the tips of their art meet", () => {
    expect(pair([14, 18], GRAY)).toEqual(["0,0 1x1", "1,0 1x1"]);
    expect(pair([12, 20], GRAY)).toEqual(["0,0 2x1"]);
  });

  it("joins no cells with the frame of a found item between them, and takes no bright art for a frame", () => {
    const frame = [235, 215, 200];
    expect(pair([6, 26], GRAY, frame)).toEqual(["0,0 1x1", "1,0 1x1"]);
    expect(pair([1, 31], (y) => [90 + 4 * y, 90 + 4 * y, 90 + 4 * y])).toEqual([
      "0,0 2x1",
    ]);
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

    expect(
      text(findItems(image, { left: 0, top: 0, cell }, tabSize(true))),
    ).toEqual(["0,0 2x1", "2,0 1x1"]);
  });
});
