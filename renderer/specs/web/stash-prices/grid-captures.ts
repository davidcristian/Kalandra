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

// Crops of the maintainer's stash grid from 2560 x 1440 screenshots, scaled down to a window height of 1125
const VIEW = { width: 2000, height: 1125, dpr: 1 };
const NONE: GridCorrection = { unit: "px", left: 0, top: 0, cell: 0 };
const CROP_LEFT = 20;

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

/** Returns the real empty tab with the layout. */
export function realTab(tab: TabLayout): GridCapture {
  const kind = tab.quad ? "quad" : "normal";
  const place = tab.folder ? "folder" : "no-folder";
  const cropTop = tab.folder ? 171 : 135;
  return {
    image: readRgbPng(`${kind}-${place}-1125.png`),
    gridOf: (layout) => {
      const grid = stashGrid(VIEW, layout, NONE);
      return {
        ...grid,
        left: grid.left - CROP_LEFT,
        top: grid.top - cropTop,
      };
    },
  };
}
