import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import type { TextLine } from "@ipc/text-reading";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";

// panel-1124.png, panel-1125.png, panel-1440.png and panel-german.png are the maintainer's. The other panel captures are by Endre Sølvberg Tønnessen, under the notice in LICENSES/MIT.txt, turned to gray here.

/** Reads a gray PNG whose lines all have the filter that stores the difference to the line above. */
export function readGrayPng(file: string): PixelImage {
  const png = fs.readFileSync(path.join(__dirname, file));
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const size = png.readUInt32BE(33);
  const lines = zlib.inflateSync(png.subarray(41, 41 + size));
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const above = new Uint8Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      above[x] += lines[y * (width + 1) + 1 + x];
      data.fill(above[x], (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  return { width, height, data };
}

/** A capture of the open panel in the game: its rewards, and the height of the game window it was taken in. */
export interface PanelCapture {
  image: PixelImage;
  windowHeight: number;
  /** The rows that show whole, from top to bottom. */
  rewards: string[];
}

export function shortRows(): PanelCapture {
  return {
    image: readGrayPng("panel-998.png"),
    windowHeight: 998,
    rewards: [
      "1x Warding Rune of Hollowing",
      "1x Warding Rune of Bodyguards",
      "1x Warding Rune of Equinox",
      "1x Warding Rune of Obsession",
      "1x Warding Rune of Armature",
    ],
  };
}

/** Four rows with the name under the runes, four with it beside them, and a row that the panel's edge cuts off. */
export function wrappedRows(): PanelCapture {
  return {
    image: readGrayPng("panel-2160.png"),
    windowHeight: 2160,
    rewards: [
      "1x Olroth's Saga",
      "1x Vorana's Saga",
      "1x Uhtred's Saga",
      "1x Medved's Saga",
      "3x Artificer's Orb",
      "1x Greater Robust Rune",
      "1x Greater Resolve Rune",
      "1x Greater Adept Rune",
    ],
  };
}

/** Two rows above empty paper that is almost as bright as they are. */
export function fewRows(): PanelCapture {
  return {
    image: readGrayPng("panel-1125.png"),
    windowHeight: 1125,
    rewards: [
      "1x Craiceann's Rune of Recovery",
      "1x Craiceann's Rune of Warding",
    ],
  };
}

/** The panel of the controller's interface, whose rows all have the name under the runes. */
export function controllerRows(): PanelCapture {
  return {
    image: readGrayPng("panel-1124.png"),
    windowHeight: 1124,
    rewards: [
      "1x Greater Orb of Transmutation",
      "1x Greater Orb of Augmentation",
      "Uncut Support Gem",
      "Uncut Skill Gem",
    ],
  };
}

/** The controller's panel with a bright border around the second row, which is selected. */
export function selectedRow(): PanelCapture {
  return {
    image: readGrayPng("panel-1440.png"),
    windowHeight: 1440,
    rewards: [
      "1x Rune of Renown",
      "1x Lesser Ward Rune",
      "1x Lesser Mind Rune",
      "1x Artificer's Orb",
    ],
  };
}

/** The panel of the game in German, whose rows have the name beside the runes. */
export function germanRows(): PanelCapture {
  return {
    image: readGrayPng("panel-german.png"),
    windowHeight: 1124,
    rewards: [
      "1x Uralte Rune der Hexerei",
      "1x Rune der Reichweite",
      "1x Rune der Grundlagen",
      "1x Rune des Ruhmes",
      "1x Kleine Schutzrune",
      "1x Kleine Geistrune",
      "1x Handwerkersphäre",
    ],
  };
}

/** Returns a 16:9 game window with random dark colors and, unless it is null, the panel at `left`, `top`. */
export function gameWindow(
  windowHeight: number,
  panel: PixelImage | null,
  left = 0,
  top = 0,
): PixelImage {
  const width = Math.round((windowHeight * 16) / 9);
  const data = new Uint8ClampedArray(width * windowHeight * 4).fill(255);
  let seed = 7;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    data.fill((seed >> 8) & 127, i, i + 3);
  }
  if (panel) {
    for (let y = 0; y < panel.height; y++) {
      for (let x = 0; x < panel.width * 4; x++) {
        data[((top + y) * width + left) * 4 + x] =
          panel.data[y * panel.width * 4 + x];
      }
    }
  }
  return { width, height: windowHeight, data };
}

/** Stands in for the text recognition: returns `texts` in the places of the lines of dark pixels, from the top. */
export function recognize(
  image: PixelImage,
  texts: readonly string[],
): TextLine[] {
  const isDark = (y: number) => {
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4] < 60) return true;
    }
    return false;
  };
  const bands: Array<{ top: number; bottom: number }> = [];
  for (let y = 0; y < image.height; y++) {
    if (!isDark(y)) continue;
    const last = bands.at(-1);
    if (last && y - last.bottom <= 4) last.bottom = y;
    else bands.push({ top: y, bottom: y });
  }
  // The torn edge of a row can leave a dark line or two, which are no text
  return bands
    .filter(({ top, bottom }) => bottom - top >= 6)
    .map((band, i) => ({
      ...band,
      left: 0,
      right: image.width,
      words: [],
      text: texts[i] ?? "",
    }));
}
