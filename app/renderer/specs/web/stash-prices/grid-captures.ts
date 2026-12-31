import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import {
  type Grid,
  type GridCorrection,
  stashGrid,
  type TabLayout,
} from "@/web/stash-prices/stash-grid";
import {
  RITUAL_PLACES,
  ritualGrid,
  type RitualPlace,
} from "@/web/stash-prices/ritual-grid";

// Crops of the maintainer's stash grid from 2560 x 1440 screenshots, scaled down to a window height of 1125.
const VIEW = { width: 2000, height: 1125, dpr: 1 };
const NONE: GridCorrection = { unit: "px", left: 0, top: 0, cell: 0 };

/** Reads an RGB PNG whose lines all have the filter that stores the difference to the line above. */
function readRgbPng(file: string): PixelImage {
  const png = fs.readFileSync(path.join(__dirname, file));
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const size = png.readUInt32BE(33);
  const lines = zlib.inflateSync(png.subarray(41, 41 + size));
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const above = new Uint8Array(width * 3);
  for (let y = 0; y < height; y++) {
    for (let at = 0; at < width * 3; at++) {
      above[at] += lines[y * (width * 3 + 1) + 1 + at];
      data[(y * width + Math.floor(at / 3)) * 4 + (at % 3)] = above[at];
    }
  }
  return { width, height, data };
}

/** A crop of a tab in the game, and the grids that the app would read in it if the tab had the layout. */
export interface GridCapture {
  image: PixelImage;
  gridOf: (layout: TabLayout) => Grid;
}

/** Returns 7 full columns of a real normal tab in a 2160 pixel high game, docs/reference-images/DumpSortCurrency.jpg, at half its size. */
export function realFullTab(): GridCapture {
  const cell = 105 / 2;
  return {
    image: readRgbPng("full-tab-2160.png"),
    // The crop has no corner of the stash, so the controller layout is never in it
    gridOf: ({ quad, folder, controller }) => ({
      left: controller ? 1000 : 0,
      top: folder ? -4 * cell : (-4 - (47 / 1440) * (1080 / 52.5)) * cell,
      cell: quad ? cell / 2 : cell,
    }),
  };
}

/** Returns 5 full columns and 6 rows of rings in a normal tab outside a folder at 2560 x 1440, whose art reaches the lines. */
export function realRingTab(): GridCapture {
  const view = { width: 2560, height: 1440, dpr: 1 };
  return {
    image: readRgbPng("full-rings-1440.png"),
    gridOf: (layout) => {
      const grid = stashGrid(view, layout, NONE);
      return { ...grid, left: grid.left - 20, top: grid.top - 165 };
    },
  };
}

/** Returns the cells of columns 13 to 19 and rows 2 to 11 of a real quad tab at 2560 x 1440, with six items side by side. */
export function realQuadItems(): { image: PixelImage; grid: Grid } {
  return {
    image: readRgbPng("quad-items-1440.png"),
    grid: { left: -13 * 35, top: -2 * 35, cell: 35 },
  };
}

/**
 * Returns two real rings beside each other in the last cells of a quad tab at 2560 x 1440, each in the frame of an item that
 * the search finds. The other cells of the first three rows are drawn: empty, with the lines of a real tab.
 */
export function realQuadRings(): { image: PixelImage; grid: Grid } {
  const rings = readRgbPng("quad-rings-1440.png");
  const cell = 35;
  const grid = { left: 3, top: 2, cell };
  const width = grid.left + 24 * cell + 3;
  const height = grid.top + 3 * cell + 3;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const fromLine = [(x - grid.left) % cell, (y - grid.top) % cell];
      const color = fromLine.includes(0)
        ? [44, 36, 21, 255]
        : fromLine.includes(1)
          ? [20, 15, 9, 255]
          : [5, 5, 5, 255];
      data.set(color, (y * width + x) * 4);
    }
  }
  const left = width - rings.width;
  for (let y = 0; y < rings.height; y++) {
    const line = rings.data.subarray(
      y * rings.width * 4,
      (y + 1) * rings.width * 4,
    );
    data.set(line, (y * width + left) * 4);
  }
  return { image: { width, height, data }, grid };
}

/** Returns a real quad tab of the controller layout outside a folder at 2560 x 1440 with HDR on, which has brighter lines. */
export function realHdrTab(): GridCapture {
  const view = { width: 2560, height: 1440, dpr: 1 };
  return {
    image: readRgbPng("controller-quad-no-folder-hdr-1440.png"),
    gridOf: (layout) => {
      const grid = stashGrid(view, layout, NONE);
      return { ...grid, left: grid.left - 300, top: grid.top - 214 };
    },
  };
}

/** Returns a real tab with the layout, empty but for the quad one of the controller layout in a folder. */
export function realTab(tab: TabLayout): GridCapture {
  const kind = tab.quad ? "quad" : "normal";
  const place = tab.folder ? "folder" : "no-folder";
  const layoutName = tab.controller ? "controller-" : "";
  const cropLeft = tab.controller ? 230 : 20;
  const cropTop = tab.controller ? 165 : tab.folder ? 171 : 135;
  return {
    image: readRgbPng(`${layoutName}${kind}-${place}-1125.png`),
    gridOf: (layout) => {
      const grid = stashGrid(VIEW, layout, NONE);
      return {
        ...grid,
        left: grid.left - cropLeft,
        top: grid.top - cropTop,
      };
    },
  };
}

/**
 * Returns the left part of the Favours window of a Ritual in a 2000 x 1124 screenshot, and the grid of a place in it.
 * The game dims each item that the player has too little tribute for, which are all of them in the last one.
 */
export function realRitual(shown: "keyboard" | "controller" | "no-tribute"): {
  image: PixelImage;
  gridOf: (place: RitualPlace) => Grid;
} {
  const [cropLeft, cropTop] = shown === "controller" ? [225, 314] : [312, 270];
  const file = {
    "keyboard": "ritual-1124.png",
    "controller": "controller-ritual-1124.png",
    "no-tribute": "ritual-no-tribute-1124.png",
  }[shown];
  return {
    image: readRgbPng(file),
    gridOf: (place) => {
      const grid = ritualGrid({ width: 2000, height: 1124, dpr: 1 }, place);
      return {
        ...grid,
        left: grid.left - cropLeft,
        top: grid.top - cropTop,
      };
    },
  };
}

/**
 * Returns the left part of the Favours window of a Ritual in a 5120 x 1440 screenshot, with a shield whose art covers the
 * ornament in its bottom right corner, and the window's grid in it.
 */
export function realRitualShield(): { image: PixelImage; grid: Grid } {
  const view = { width: 5120, height: 1440, dpr: 1 };
  const grid = ritualGrid(view, RITUAL_PLACES[0]);
  return {
    image: readRgbPng("ritual-shield-1440.png"),
    grid: { ...grid, left: grid.left - 1677, top: grid.top - 344 },
  };
}
