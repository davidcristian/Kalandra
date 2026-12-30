import type { TextLine, TextReading, TextWord } from "@ipc/text-reading";
import type { Config } from "@/web/Config";
import type { TextImage } from "@/web/expedition-prices/reward-text-image";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import type { GameFrame } from "@/web/screen-reading/game-frame";
import { frameMapping, type Viewport } from "@/web/stash-prices/stash-grid";
import { parseRatio, type Ratio } from "./parse-ratio";
import { readRatioText } from "./ratio-digits";

// The window scales with the height of the game window. These are shares of that height, measured on a capture of 1440
const NAMES_APART = 665 / 1440;
const LEFT_TOLERANCE = 18 / 1440;
const ROW_TOLERANCE = 12 / 1440;
// A long name is on two lines, above and below the middle of its box
const NAME_REACH = 30 / 1440;
const NAME_WIDTH = 245 / 1440;
// Less than the space between the icon and the name
const NAME_MARGIN = 3 / 1440;
// More than the space between two words, and less than the one between the icon and the name
const WORD_SPACE = 11 / 1440;
// The icon shows the tier of an orb as I, II or III, right before its name, and Windows can join the two
const TIER_REACH = 32 / 1440;
const TIER = /^[Iil1|]{1,3}$/;
const TIER_MARK = /^[Iil1|]{1,3}(?=\p{L}{2})/u;
/** The market ratio, from the left edge of the wanted item's name and the middle of the names. */
const RATIO = {
  left: 298 / 1440,
  top: -73 / 1440,
  width: 244 / 1440,
  height: 30 / 1440,
};
/** The whole window, from the same place. */
const WINDOW = {
  left: -101 / 1440,
  top: -173 / 1440,
  width: 1043 / 1440,
};
/** The part of the game window's height that can show the names. The chat is below it. */
const SEARCHED = 0.5;

/** The open Currency Exchange: its two items, and the market ratio or null when it could not be read. */
export interface ExchangeReading {
  want: string;
  have: string;
  ratio: Ratio | null;
  /** The place of the window, in CSS pixels of the overlay. */
  window: { left: number; top: number; width: number };
}

/** What a reading needs besides the frame. */
export interface ExchangeSources {
  /** Reads the text of an image with the recognition of Windows. */
  readText: (image: TextImage) => Promise<TextReading>;
  /** Returns the item that a text names, or null for none. */
  itemOf: (text: string) => string | null;
  /** The language of the game. */
  language: Config["language"];
}

const middle = ({ top, bottom }: TextWord) => (top + bottom) / 2;

/** Returns whether a word comes after another one of its name. A name that starts with it is another item's. */
function isLaterWord(
  word: TextWord,
  words: readonly TextWord[],
  height: number,
): boolean {
  return words.some(
    (other) =>
      other.left < word.left &&
      Math.abs(word.left - other.right) < WORD_SPACE * height &&
      Math.abs(middle(word) - middle(other)) <= ROW_TOLERANCE * height &&
      !TIER.test(other.text),
  );
}

/** Returns the text of the name box whose text starts at `left` near `row`, and the middle of it. */
function nameAt(
  words: readonly TextWord[],
  left: number,
  row: number,
  height: number,
) {
  const own = words.filter(
    (word) =>
      word.left >= left - TIER_REACH * height &&
      word.right > left &&
      word.right <= left + NAME_WIDTH * height &&
      Math.abs(middle(word) - row) <= NAME_REACH * height,
  );
  const lines: TextWord[][] = [];
  for (const word of own.sort((a, b) => middle(a) - middle(b))) {
    const line = lines.at(-1);
    const isSame =
      line && middle(word) - middle(line[0]) <= ROW_TOLERANCE * height;
    if (isSame) line.push(word);
    else lines.push([word]);
  }
  const top = Math.min(...own.map((word) => word.top));
  const bottom = Math.max(...own.map((word) => word.bottom));
  return {
    text: lines
      .flatMap((line) => line.sort((a, b) => a.left - b.left))
      .map(({ text, left: start }) =>
        start < left - TIER_REACH * 0.3 * height
          ? text.replace(TIER_MARK, "")
          : text,
      )
      .join(" "),
    middle: (top + bottom) / 2,
  };
}

/** Two texts that are where the names of the exchange are, one of them maybe not read well. */
interface Candidate {
  want: string | null;
  have: string | null;
  left: number;
  /** The middle of the name boxes. */
  row: number;
}

/**
 * Finds the texts that are side by side at the distance of the two names, where at least one is an item. It goes by the
 * words, since Windows can join a name with a text behind the exchange, such as the name of an NPC.
 */
function candidates(
  lines: readonly TextLine[],
  height: number,
  itemOf: (text: string) => string | null,
): Candidate[] {
  const words = lines.flatMap((line) => line.words);
  const starts = words.filter((word) => !isLaterWord(word, words, height));
  return starts.flatMap((first) =>
    starts.flatMap((second): Candidate[] => {
      const apart = second.left - first.left - NAMES_APART * height;
      if (Math.abs(apart) > LEFT_TOLERANCE * height) return [];
      if (Math.abs(middle(first) - middle(second)) > NAME_REACH * height) {
        return [];
      }
      const wanted = nameAt(words, first.left, middle(first), height);
      const owned = nameAt(words, second.left, middle(second), height);
      const want = itemOf(wanted.text);
      const have = itemOf(owned.text);
      const { left } = first;
      if (want === null && have === null) return [];
      if (want === null) return [{ want, have, left, row: owned.middle }];
      if (have === null) return [{ want, have, left, row: wanted.middle }];
      const isRow =
        Math.abs(wanted.middle - owned.middle) <= ROW_TOLERANCE * height;
      const row = (wanted.middle + owned.middle) / 2;
      return isRow && want !== have ? [{ want, have, left, row }] : [];
    }),
  );
}

interface Pair {
  want: string;
  have: string;
  left: number;
  row: number;
}

function pairOf({ want, have, left, row }: Candidate): Pair | null {
  return want !== null && have !== null && want !== have
    ? { want, have, left, row }
    : null;
}

/** Finds the two item names, or returns null when the text has none, or only one that is an item. */
export function findPair(
  lines: readonly TextLine[],
  height: number,
  itemOf: (text: string) => string | null,
): Pair | null {
  for (const candidate of candidates(lines, height, itemOf)) {
    const pair = pairOf(candidate);
    if (pair) return pair;
  }
  return null;
}

/** Returns a part of an image, twice as large. */
function enlarged(
  image: PixelImage,
  box: { left: number; top: number; width: number; height: number },
): TextImage {
  const width = Math.round(box.width) * 2;
  const height = Math.round(box.height) * 2;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const inside = (value: number, size: number) =>
    Math.max(0, Math.min(size - 1, Math.round(value)));
  for (let i = 0; i < width * height; i++) {
    const x = inside(box.left + Math.floor((i % width) / 2), image.width);
    const y = inside(box.top + Math.floor(i / width / 2), image.height);
    const from = (y * image.width + x) * 4;
    data.set(image.data.subarray(from, from + 3), i * 4);
  }
  return { width, height, data };
}

/**
 * Finds the pair when only one name was read, with one more reading of the other name's box alone. With the icon and its
 * tier beside a name, Windows can leave out a line of the name.
 */
async function rereadPair(
  image: PixelImage,
  lines: readonly TextLine[],
  height: number,
  { readText, itemOf }: ExchangeSources,
): Promise<Pair | null> {
  const candidate = candidates(lines, height, itemOf).at(0);
  if (!candidate) return null;
  const isWant = candidate.want === null;
  const left = candidate.left + (isWant ? 0 : NAMES_APART * height);
  const box = enlarged(image, {
    left: left - NAME_MARGIN * height,
    top: candidate.row - NAME_REACH * height,
    width: NAME_WIDTH * height,
    height: 2 * NAME_REACH * height,
  });
  const text = linesOf(await readText(box))
    .map((line) => line.text)
    .join(" ");
  const read = itemOf(text);
  return pairOf(
    isWant ? { ...candidate, want: read } : { ...candidate, have: read },
  );
}

function linesOf(reading: TextReading): TextLine[] {
  if ("error" in reading) throw new Error(reading.error);
  return reading.lines;
}

/** Reads the open Currency Exchange in a frame of the game window, or returns null when it shows none with two items. */
export async function readExchange(
  frame: GameFrame,
  viewport: Viewport,
  sources: ExchangeSources,
): Promise<ExchangeReading | null> {
  const mapping = frameMapping(frame.size, viewport);
  const height = viewport.height * mapping.scale;
  const image = frame.read({
    width: frame.size.width,
    height: Math.min(
      frame.size.height,
      Math.round(mapping.top + SEARCHED * height),
    ),
    scale: 1,
  });
  // The size of a canvas' pixels is in getters, which a spread leaves out
  const { width, height: lines, data } = image;
  const pixels = { width, height: lines, data: new Uint8ClampedArray(data) };
  const read = linesOf(await sources.readText(pixels));
  const pair =
    findPair(read, height, sources.itemOf) ??
    (await rereadPair(pixels, read, height, sources));
  if (pair === null) return null;
  const ratio = readRatioText(image, {
    left: Math.round(pair.left + RATIO.left * height),
    top: Math.round(pair.row + RATIO.top * height),
    width: Math.round(RATIO.width * height),
    height: Math.round(RATIO.height * height),
  });
  const toCss = (share: number) => (share * height) / mapping.scale;
  const window = {
    left: (pair.left - mapping.left) / mapping.scale + toCss(WINDOW.left),
    top: (pair.row - mapping.top) / mapping.scale + toCss(WINDOW.top),
    width: toCss(WINDOW.width),
  };
  return {
    want: pair.want,
    have: pair.have,
    ratio: ratio === null ? null : parseRatio(ratio, sources.language),
    window,
  };
}
