import { describe, expect, it } from "vitest";
import { drawScaled } from "@specs/web/stash-prices/fake-capture";
import {
  findPanelRows,
  type PanelRow,
} from "@/web/expedition-prices/panel-rows";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import {
  controllerRows,
  fewRows,
  gameWindow,
  selectedRow,
  shortRows,
  wrappedRows,
} from "./captures";

/** Finds the rows as the watcher does, in the frame scaled to a window 720 pixels high, in pixels of the frame. */
function findRows(frame: PixelImage): PanelRow[] {
  const scale = 720 / frame.height;
  const area = { width: frame.height * 0.62, height: frame.height * 0.8 };
  return findPanelRows(drawScaled(frame, { ...area, scale }), 720).map(
    (row) => ({
      left: row.left / scale,
      top: row.top / scale,
      width: row.width / scale,
      height: row.height / scale,
      wrapped: row.wrapped,
    }),
  );
}

describe("findPanelRows", () => {
  it("finds the rows with the name beside the runes", () => {
    const { image, windowHeight } = shortRows();
    const rows = findRows(gameWindow(windowHeight, image, 30, 120));

    expect(rows.map((row) => row.wrapped)).toEqual(Array(5).fill(false));
    const tops = [131, 175, 219, 263, 307];
    rows.forEach((row, i) => {
      expect(Math.abs(row.top - tops[i])).toBeLessThan(4);
      expect(Math.abs(row.left - 36)).toBeLessThan(4);
      expect(Math.abs(row.width - 455)).toBeLessThan(3);
    });
  });

  it("finds the rows with the name under the runes, and leaves out the row that the panel cuts off", () => {
    const { image, windowHeight, rewards } = wrappedRows();
    const rows = findRows(gameWindow(windowHeight, image, 60, 250));

    expect(rows).toHaveLength(rewards.length);
    expect(rows.map((row) => row.wrapped)).toEqual([
      ...Array(4).fill(true),
      ...Array(4).fill(false),
    ]);
  });

  it("finds the rows of a short list over bright empty paper, wherever the smaller frame's pixels fall", () => {
    const { image, windowHeight } = fewRows();
    for (const [left, top] of [
      [0, 90],
      [1, 90],
      [0, 91],
      [1, 91],
    ]) {
      const rows = findRows(gameWindow(windowHeight, image, left, top));

      expect(rows.map((row) => row.wrapped)).toEqual([false, false]);
      [159, 208].forEach((rowTop, i) => {
        expect(Math.abs(rows[i].top - top + 90 - rowTop)).toBeLessThan(5);
        expect(Math.abs(rows[i].left - left - 52)).toBeLessThan(5);
      });
    }
  });

  it("finds the same rows of the controller's panel in every frame, however the game lights them", () => {
    const { image, windowHeight } = controllerRows();
    const ROW = 84.3;
    for (const lit of [0, 1, 2, 3]) {
      for (const light of [1, 1.06, 1.12, 1.18]) {
        const data = image.data.map((level, i) => {
          const y = Math.floor(i / 4 / image.width);
          return Math.floor((y - 16) / ROW) === lit ? level * light : level;
        });
        const rows = findRows(
          gameWindow(windowHeight, { ...image, data }, 36, 262),
        );

        expect(rows.map((row) => row.wrapped)).toEqual(Array(4).fill(true));
        rows.forEach((row, i) => {
          expect(Math.abs(row.top - 278 - i * ROW)).toBeLessThan(5);
        });
      }
    }
  });

  it("leaves the border of the selected row out, wherever the smaller frame's pixels fall", () => {
    const { image, windowHeight } = selectedRow();
    for (const top of [632, 633]) {
      const rows = findRows(gameWindow(windowHeight, image, 50, top));

      expect(rows.map((row) => row.wrapped)).toEqual(Array(4).fill(true));
      [643, 752, 860, 968].forEach((rowTop, i) => {
        expect(Math.abs(rows[i].top - top + 632 - rowTop)).toBeLessThan(5);
        expect(rows[i].height).toBeLessThan(102);
      });
    }
  });

  it("finds nothing in the game without the panel, in a black frame and in a white one", () => {
    const flat = (level: number): PixelImage => ({
      width: 446,
      height: 576,
      data: new Uint8ClampedArray(446 * 576 * 4).fill(level),
    });

    expect(findRows(gameWindow(998, null))).toEqual([]);
    expect(findPanelRows(flat(0), 720)).toEqual([]);
    expect(findPanelRows(flat(255), 720)).toEqual([]);
  });

  it("finds nothing in bright bars of another height or width, as other panels have", () => {
    const bars = (width: number, height: number): PixelImage => {
      const frame = gameWindow(720, null);
      const data = Uint8ClampedArray.from(frame.data);
      for (let top = 100; top < 400; top += height + 6) {
        for (let y = top; y < top + height; y++) {
          data.fill(170, (y * 1280 + 20) * 4, (y * 1280 + 20 + width) * 4);
        }
      }
      return { ...frame, data };
    };

    expect(findRows(bars(328, 27))).not.toEqual([]);
    expect(findRows(bars(328, 38))).toEqual([]);
    expect(findRows(bars(328, 12))).toEqual([]);
    expect(findRows(bars(160, 27))).toEqual([]);
  });

  it("finds nothing in an image narrower than a row", () => {
    const narrow = {
      width: 100,
      height: 576,
      data: new Uint8ClampedArray(100 * 576 * 4).fill(170),
    };
    expect(findPanelRows(narrow, 720)).toEqual([]);
  });
});
