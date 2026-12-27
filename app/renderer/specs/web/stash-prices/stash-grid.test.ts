import { describe, expect, it } from "vitest";
import {
  frameMapping,
  type GridCorrection,
  gridInFrame,
  needsQuad,
  sampleArea,
  scaleGrid,
  stashGrid,
  type Viewport,
} from "@/web/stash-prices/stash-grid";
import { NORMAL_TAB, QUAD_TAB } from "./synthetic-stash";

const NONE: GridCorrection = { unit: "px", left: 0, top: 0, cell: 0 };

const FULL_HD: Viewport = { width: 1920, height: 1080, dpr: 1 };

describe("stashGrid", () => {
  it("places a normal tab's grid by the window height alone", () => {
    expect(stashGrid(FULL_HD, NORMAL_TAB, NONE)).toEqual({
      left: 17,
      top: 161,
      cell: 52.5,
    });
    expect(
      stashGrid({ width: 2560, height: 1080, dpr: 1 }, NORMAL_TAB, NONE),
    ).toEqual({ left: 17, top: 161, cell: 52.5 });
    const at720 = stashGrid(
      { width: 1280, height: 720, dpr: 1 },
      NORMAL_TAB,
      NONE,
    );
    expect(at720.left).toBeCloseTo(17 * (2 / 3));
    expect(at720.top).toBeCloseTo(161 * (2 / 3));
    expect(at720.cell).toBe(35);
  });

  it("gives a quad tab the same corner and cells half as wide", () => {
    expect(stashGrid(FULL_HD, QUAD_TAB, NONE)).toEqual({
      left: 17,
      top: 161,
      cell: 26.25,
    });
  });

  it("adds a correction in pixels of the game window, which are CSS pixels times the scale", () => {
    const corrected = stashGrid(
      { width: 1920, height: 1080, dpr: 1.5 },
      NORMAL_TAB,
      {
        unit: "px",
        left: 3,
        top: -6,
        cell: 1.5,
      },
    );

    expect(corrected.left).toBeCloseTo(17 + 2);
    expect(corrected.top).toBeCloseTo(161 - 4);
    expect(corrected.cell).toBeCloseTo(52.5 + 1);
  });

  it("adds a correction in percent of the window height, the same at every resolution", () => {
    const correction: GridCorrection = {
      unit: "%",
      left: 0.5,
      top: -1,
      cell: 0.1,
    };

    expect(stashGrid(FULL_HD, NORMAL_TAB, correction)).toEqual({
      left: 17 + 5.4,
      top: 161 - 10.8,
      cell: 52.5 + 1.08,
    });
    const at1440 = stashGrid(
      { width: 2560, height: 1440, dpr: 1 },
      NORMAL_TAB,
      correction,
    );
    expect(at1440.top / 1440).toBeCloseTo((161 - 10.8) / 1080);
  });

  it("reads a correction that is not a number as 0, and keeps a cell at least 1 pixel wide", () => {
    expect(
      stashGrid(FULL_HD, NORMAL_TAB, {
        unit: "px",
        left: Number.NaN,
        top: Number.POSITIVE_INFINITY,
        cell: -1000,
      }),
    ).toEqual({ left: 17, top: 161, cell: 1 });
  });
});

describe("the grid of a tab outside a folder", () => {
  // The first grid line in two screenshots of a 2560 x 1440 game: y 215 in a folder and y 168 outside one
  it.each([false, true])(
    "is 47 pixels higher at 2560 x 1440 (quad: %s)",
    (quad) => {
      const view: Viewport = { width: 2560, height: 1440, dpr: 1 };
      const inFolder = stashGrid(view, { ...NORMAL_TAB, quad }, NONE);
      const outside = stashGrid(
        view,
        { ...NORMAL_TAB, quad, folder: false },
        NONE,
      );

      expect(Math.round(inFolder.top)).toBe(215);
      expect(Math.round(outside.top)).toBe(168);
      expect(outside).toEqual({
        ...inFolder,
        top: expect.closeTo(inFolder.top - 47, 6) as number,
      });
    },
  );
});

describe("the grid of the controller layout", () => {
  // The first grid lines in four screenshots of a 2560 x 1440 game: x 311, and y 229 in a folder and y 224 outside one
  it.each([false, true])(
    "is further right with larger cells, and 5 pixels lower in a folder (quad: %s)",
    (quad) => {
      const view: Viewport = { width: 2560, height: 1440, dpr: 1 };
      const at = (folder: boolean) =>
        stashGrid(view, { quad, folder, controller: true }, NONE);
      const cell = quad ? 36 : 72;

      expect(at(true).left).toBeCloseTo(311);
      expect(at(true).top).toBeCloseTo(229);
      expect(at(true).cell).toBeCloseTo(cell);
      expect(at(false).left).toBeCloseTo(311);
      expect(at(false).top).toBeCloseTo(224);
      expect(at(false).cell).toBeCloseTo(cell);
    },
  );
});

describe("the grid of the controller layout beside 16:9", () => {
  const at = (width: number, controller: boolean, blackBar = 0) =>
    stashGrid(
      { width, height: 2091, dpr: 1 },
      { quad: false, folder: false, controller },
      NONE,
      blackBar,
    );

  // The game's lines in a screenshot of a game of 3838 x 2091 pixels
  it("is where a screenshot of a wider game shows it", () => {
    const { left, top, cell } = at(3838, true);
    expect(Math.abs(left - 503)).toBeLessThan(2);
    expect(Math.abs(top - 324)).toBeLessThan(2);
    expect(cell).toBeCloseTo(104.55);
  });

  it("moves with the width of the game's picture, without its black bars", () => {
    const moved = at(4238, true).left - at(3838, true).left;
    expect(moved).toBeCloseTo(0.43 * 400);
    expect(at(4038, true, 100).left).toBeCloseTo(at(3838, true).left + 100);
    expect(at(4238, false).left).toBeCloseTo(at(3838, false).left);
  });
});

describe("needsQuad", () => {
  it("needs a quad tab for an item that reaches past the 12th column or row", () => {
    expect(needsQuad([])).toBe(false);
    expect(needsQuad([{ x: 11, y: 11, w: 1, h: 1 }])).toBe(false);
    expect(needsQuad([{ x: 10, y: 9, w: 2, h: 3 }])).toBe(false);
    expect(needsQuad([{ x: 11, y: 0, w: 2, h: 1 }])).toBe(true);
    expect(needsQuad([{ x: 0, y: 10, w: 1, h: 3 }])).toBe(true);
    expect(needsQuad([{ x: 23, y: 23, w: 1, h: 1 }])).toBe(true);
  });
});

describe("frameMapping", () => {
  it("maps a borderless game's frame one to one, or by the display scale", () => {
    expect(frameMapping({ width: 1920, height: 1080 }, FULL_HD)).toEqual({
      left: 0,
      top: 0,
      scale: 1,
    });
    expect(
      frameMapping(
        { width: 3840, height: 2160 },
        { width: 1920, height: 1080, dpr: 2 },
      ),
    ).toEqual({ left: 0, top: 0, scale: 2 });
  });

  it("finds the client area under the title bar of a windowed game", () => {
    // Window capture on Windows 11 keeps a 1 pixel border and a 31 pixel title bar
    expect(
      frameMapping(
        { width: 1602, height: 933 },
        { width: 1600, height: 900, dpr: 1 },
      ),
    ).toEqual({ left: 1, top: 32, scale: 1 });
  });

  it("scales the overlay down to a frame smaller than the window", () => {
    expect(frameMapping({ width: 960, height: 540 }, FULL_HD)).toEqual({
      left: 0,
      top: 0,
      scale: 0.5,
    });
  });
});

describe("the grid in a frame", () => {
  it("matches the cells of the 3840 x 2160 reference screenshot", () => {
    const view: Viewport = { width: 1920, height: 1080, dpr: 2 };
    const frame = { width: 3840, height: 2160 };

    // docs/reference-images/DumpSortCurrency.jpg, cropped 22 pixels from the left and 313 from the top
    expect(
      gridInFrame(stashGrid(view, NORMAL_TAB, NONE), frameMapping(frame, view)),
    ).toEqual({ left: 22 + 12, top: 313 + 9, cell: 105 });
  });

  it("scales a grid with the image it is in", () => {
    expect(scaleGrid({ left: 34, top: 322, cell: 105 }, 0.5)).toEqual({
      left: 17,
      top: 161,
      cell: 52.5,
    });
  });
});

describe("sampleArea", () => {
  it("reads the frame up to the grid's far corner, at the scale of a 32 pixel quad cell", () => {
    expect(
      sampleArea(
        { width: 3840, height: 2160 },
        { left: 34, top: 322, cell: 105 },
      ),
    ).toEqual({ width: 34 + 1260, height: 322 + 1260, scale: 32 / 52.5 });
  });

  it("keeps a small frame at its size and inside its edges", () => {
    expect(
      sampleArea({ width: 800, height: 600 }, { left: 10, top: 70, cell: 30 }),
    ).toEqual({ width: 370, height: 430, scale: 1 });
    expect(
      sampleArea({ width: 300, height: 200 }, { left: 10, top: 70, cell: 30 }),
    ).toEqual({ width: 300, height: 200, scale: 1 });
    expect(
      sampleArea(
        { width: 300, height: 200 },
        { left: -900, top: -900, cell: 30 },
      ),
    ).toEqual({ width: 1, height: 1, scale: 1 });
  });
});
