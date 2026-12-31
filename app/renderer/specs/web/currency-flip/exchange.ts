import type { TextLine } from "@ipc/text-reading";
import { gameWindow, readGrayPng } from "@specs/web/expedition-prices/captures";
import { fakeFrame } from "@specs/web/stash-prices/fake-capture";
import type { GameFrame } from "@/web/screen-reading/game-frame";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";

/** Where the test puts the capture in the game window. */
const PLACE = { left: 300, top: 180 };

/** A game window of 1440 lines with the top of the Currency Exchange, from a capture of the game. */
function exchangeWindow(): PixelImage {
  const capture = readGrayPng("../currency-flip/exchange-1440.png");
  return gameWindow(1440, capture, PLACE.left, PLACE.top);
}

/** A line whose words share its width by their lengths. */
export function lineAt(place: Omit<TextLine, "words">): TextLine {
  const width = (place.right - place.left) / place.text.length;
  const words = [...place.text.matchAll(/\S+/g)].map((word) => ({
    ...place,
    text: word[0],
    left: place.left + word.index * width,
    right: place.left + (word.index + word[0].length) * width,
  }));
  return { ...place, words };
}

/** A line at a place in the capture. */
const line = (
  text: string,
  left: number,
  right: number,
  top: number,
  bottom: number,
): TextLine =>
  lineAt({
    text,
    left: left + PLACE.left,
    right: right + PLACE.left,
    top: top + PLACE.top,
    bottom: bottom + PLACE.top,
  });

/** The lines that Windows read around the capture in the game, with other names in place of its two. */
export function exchangeLines(want: string, have: string): TextLine[] {
  return [
    line("SLOU", -67, -1, 53, 75),
    line("I,WANT", 149, 228, 41, 59),
    line(want, 102, 205, 97, 116),
    line("WIARkÉi RATIO", 459, 618, 8, 28),
    line("v: 320", 487, 555, 41, 58),
    line("1 : 230 230", 488, 634, 97, 117),
    line("800", 522, 553, 165, 180),
    line("I HÅVE", 820, 889, 38, 59),
    line(have, 767, 922, 97, 121),
  ];
}

/** Has its size in getters of the class, as the `ImageData` of a canvas does, so a spread copy has none. */
class CanvasPixels implements PixelImage {
  constructor(private readonly image: PixelImage) {}

  get width() {
    return this.image.width;
  }

  get height() {
    return this.image.height;
  }

  get data() {
    return this.image.data;
  }
}

let drawn: PixelImage | undefined;

/** A frame of the exchange that gives its pixels as a canvas does, below a title bar of `titleBar` white lines. */
export function exchangeFrame(titleBar = 0): GameFrame {
  drawn ??= exchangeWindow();
  const { width, height, data } = drawn;
  const lines = height + titleBar;
  const whole = new Uint8ClampedArray(width * lines * 4).fill(255);
  whole.set(data, width * titleBar * 4);
  const { size, read } = fakeFrame({ width, height: lines, data: whole });
  return { size, read: (area) => new CanvasPixels(read(area)) };
}
