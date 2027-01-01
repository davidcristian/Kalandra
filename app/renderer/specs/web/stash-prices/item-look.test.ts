import { describe, expect, it } from "vitest";
import { itemLook, looksLike, withLooks } from "@/web/stash-prices/item-look";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import { findItems } from "@/web/stash-prices/picture-items";
import { type Grid, scaleGrid, tabSize } from "@/web/stash-prices/stash-grid";
import { drawScaled } from "./fake-capture";
import {
  realFullTab,
  realQuadItems,
  realQuadRings,
  realRingTab,
  realTab,
} from "./grid-captures";
import { mixColors } from "./mix-colors";
import { RED } from "./synthetic-stash";

const ring = (x: number, y: number) => ({ x, y, w: 1, h: 1 });

/** Returns the picture of a game window that is `right` pixels further right, as the app scales it. */
function captured({ width, height, data }: PixelImage, grid: Grid, right = 0) {
  const wide = {
    width: width + right,
    height,
    data: new Uint8ClampedArray((width + right) * height * 4),
  };
  for (let y = 0; y < height; y++) {
    const line = data.subarray(y * width * 4, (y + 1) * width * 4);
    wide.data.set(line, (y * wide.width + right) * 4);
  }
  const scale = 32 / grid.cell;
  return {
    image: drawScaled(mixColors(wide, 0, 0), { ...wide, scale }),
    grid: scaleGrid({ ...grid, left: grid.left + right }, scale),
  };
}

describe("looksLike", () => {
  it.each([0, 1, 2, 5])(
    "finds each item of a real quad tab again after the window moved by %i pixels, and takes none for another one",
    (right) => {
      const { image, grid } = realQuadItems();
      const items = findItems(image, grid, tabSize(true));
      const first = captured(image, grid);
      const later = captured(image, grid, right);
      const shown = ({ image, grid }: typeof first) =>
        items.map((item) => ({ ...item, look: itemLook(image, grid, item) }));

      const before = shown(first);
      const same = shown(later).map((item) =>
        before.flatMap((other, at) => (looksLike(item, other) ? [at] : [])),
      );
      expect(same).toEqual(items.map((_, at) => [at]));
    },
  );

  it("finds each real item again whose background is red for another character", () => {
    const { image, grid } = realQuadItems();
    const items = findItems(image, grid, tabSize(true));
    const shown = (from: PixelImage) =>
      items.map((item) => ({ ...item, look: itemLook(from, grid, item) }));
    const data = new Uint8ClampedArray(image.data);
    for (let at = 0; at < data.length; at += 4) {
      const [red, green, blue] = data.subarray(at, at + 3);
      if (blue - Math.max(red, green) >= 18 && blue < 60) data.set(RED, at);
    }
    const before = shown(image);
    const isSame = shown({ ...image, data }).map((item, at) =>
      looksLike(item, before[at]),
    );
    expect(isSame).toEqual(items.map(() => true));
  });

  it("tells real jewels of two colors apart, and not those of one color", () => {
    const { image, gridOf } = realRingTab();
    const grid = gridOf({ quad: false, folder: false, controller: false });
    const at = (x: number, y: number) => ({
      ...ring(x, y),
      look: itemLook(image, grid, ring(x, y)),
    });

    expect(looksLike(at(0, 0), at(1, 3))).toBe(true);
    expect(looksLike(at(1, 0), at(2, 0))).toBe(false);
  });

  it("tells items of one size in a real tab apart, but for those with one icon", () => {
    const { image, gridOf } = realFullTab();
    const grid = gridOf({ quad: false, folder: true, controller: false });
    const at = (x: number, y: number) => ({
      ...ring(x, y),
      look: itemLook(image, grid, ring(x, y)),
    });

    // Two stacks of one orb, and a jewel, a ring and a tablet beside them
    expect(looksLike(at(1, 7), at(1, 9))).toBe(true);
    for (const other of [at(0, 7), at(2, 7), at(5, 7)]) {
      expect(looksLike(at(1, 7), other)).toBe(false);
    }
  });

  describe("withLooks", () => {
    const quadTab = { quad: true, folder: true, controller: true };
    const cases = {
      full: () => {
        const { image, gridOf } = realFullTab();
        const layout = { quad: false, folder: true, controller: false };
        return { image, grid: gridOf(layout), quad: false };
      },
      found: () => ({ ...realQuadRings(), quad: true }),
      jewels: () => {
        const { image, gridOf } = realRingTab();
        const layout = { quad: false, folder: false, controller: false };
        return { image, grid: gridOf(layout), quad: false };
      },
      mixed: () => {
        const { image, gridOf } = realTab(quadTab);
        return { image, grid: gridOf(quadTab), quad: true };
      },
    };
    function looksIn(
      tab: keyof typeof cases,
      paint?: (image: PixelImage) => void,
    ) {
      const { image, grid, quad } = cases[tab]();
      paint?.(image);
      const items = withLooks(
        image,
        grid,
        findItems(image, grid, tabSize(quad)),
      );
      return { all: items.length, looks: items.filter((i) => i.look).length };
    }

    it("gives none during a search, when it made most items gray or framed those it found", () => {
      expect(looksIn("full")).toEqual({ all: expect.any(Number), looks: 0 });
      expect(looksIn("found")).toEqual({ all: 2, looks: 0 });
      // Without a found item, only the gray tells
      const gray = ({ data }: PixelImage) => {
        for (let at = 0; at < data.length; at += 4) {
          const [red, green, blue] = data.subarray(at, at + 3);
          const isNavy = blue < 60 && red < 20;
          if (!isNavy)
            data.fill(Math.round((red + green + blue) / 3), at, at + 3);
        }
      };
      expect(looksIn("jewels", gray).looks).toBe(0);
    });

    it("gives each item one without a search, also gray ones", () => {
      const { all, looks } = looksIn("mixed");
      expect(all).toBeGreaterThan(30);
      expect(looks).toBe(all);
      const jewels = looksIn("jewels");
      expect(jewels.looks).toBe(jewels.all);
    });
  });

  it("finds few pairs of items alike in a real full tab, most of them with one icon", () => {
    const { image, gridOf } = realFullTab();
    const grid = gridOf({ quad: false, folder: true, controller: false });
    // The crop has 7 columns, from the fifth row on
    const items = findItems(image, grid, tabSize(false))
      .filter(({ x, y, w }) => x + w <= 7 && y >= 4)
      .map((item) => ({ ...item, look: itemLook(image, grid, item) }));
    const alike = items.flatMap((item, at) =>
      items.slice(at + 1).filter((other) => looksLike(item, other)),
    );
    expect(items).toHaveLength(37);
    expect(alike).toHaveLength(8);
  });

  it("finds an item that the search of the stash framed", () => {
    const { image, grid } = realQuadRings();
    const places = [ring(22, 0), ring(23, 0)];
    const shown = (from: PixelImage) => {
      const picture = captured(from, grid);
      return places.map((item) => ({
        ...item,
        look: itemLook(picture.image, picture.grid, item),
      }));
    };
    const data = new Uint8ClampedArray(image.data);
    for (let at = 0; at < data.length; at += 4) {
      const [red, green, blue] = data.subarray(at, at + 3);
      if (red > 210 && green > 165 && blue < 125 && blue > 105) {
        data.set([44, 36, 21], at);
      }
    }
    const without = shown({ ...image, data });
    expect(
      shown(image).map((item, at) => looksLike(item, without[at])),
    ).toEqual([true, true]);
  });

  it("gives the item under the mouse no look", () => {
    const { image, grid } = realQuadItems();
    const amulet = ring(16, 4);
    expect(itemLook(image, grid, amulet)).toHaveLength(27);
    for (let at = 0; at < image.data.length; at += 4) {
      const [red, green, blue] = image.data.subarray(at, at + 3);
      if (blue - Math.max(red, green) >= 18) image.data.set([2, 29, 2], at);
    }
    expect(itemLook(image, grid, amulet)).toBeUndefined();
  });

  it("finds no item without a look or of another size alike", () => {
    const look = new Array<number>(27).fill(9);
    expect(looksLike({ ...ring(0, 0), look }, ring(0, 0))).toBe(false);
    expect(looksLike(ring(0, 0), { ...ring(0, 0), look })).toBe(false);
    expect(
      looksLike({ ...ring(0, 0), look }, { ...ring(0, 0), h: 2, look }),
    ).toBe(false);
  });
});
