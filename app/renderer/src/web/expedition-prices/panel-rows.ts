import type { PixelImage } from "@/web/stash-prices/cell-classifier";

/** A reward row of the Runeshape Combinations panel, in pixels of the image it was found in. */
export interface PanelRow {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Whether the reward's name is on a second line, under the runes. */
  wrapped: boolean;
}

// The panel scales with the height of the game window. These are shares of that height, measured on captures of
// 720, 1080, 1440 and 2160 pixels
const ROW_WIDTH = 0.456;
const ROW_HEIGHT = 0.037;
const WRAPPED_HEIGHT = 0.068;
const HEIGHT_TOLERANCE = 0.007;
const LARGEST_GAP = 0.016;
// The line between the two bands of a wrapped row keeps this share of the paper's brightness. The gap between two
// rows does not, and neither does the one between a row and the border that the controller's selection draws around it
const DIVIDER_LEVEL = 0.68;
// The border is lower than this, and pulses
const BORDER_HEIGHT = 0.008;

// The brightest rows must reach this level, from 0 to 255
const DARKEST_PAPER = 90;
// The least share of the brightest rows' level that is a row. The empty paper under a short list reaches 0.77 of it,
// and the darkest rows of a long list only 0.7, so the share that finds the most of the list counts
const PAPER_SHARES = [0.68, 0.72, 0.76, 0.8];
// Two shares whose rows differ by less than this share of a row's height found the same rows
const SAME_ROWS = 0.25;
const PAPER_PERCENTILE = 0.97;
const LEFT_STEP = 2;

/** The part of the game's picture that can show the panel, as shares of the window's height. */
export const PANEL_AREA = { width: 0.62, height: 0.8 };

interface Span {
  start: number;
  end: number;
}

function mean(levels: Float64Array, { start, end }: Span): number {
  const sum = levels
    .subarray(start, end)
    .reduce((total, level) => total + level, 0);
  return sum / (end - start);
}

/** Returns the brightness of a pixel, from 0 to 255. */
export function brightness(image: PixelImage, x: number, y: number): number {
  const i = (y * image.width + x) * 4;
  const { data } = image;
  return data[i] * 0.3 + data[i + 1] * 0.6 + data[i + 2] * 0.1;
}

/** Returns, for each line of the image, the sums of the brightness from its left edge to each pixel. */
function brightnessSums(image: PixelImage): Float64Array {
  const stride = image.width + 1;
  const sums = new Float64Array(stride * image.height);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      sums[y * stride + x + 1] = sums[y * stride + x] + brightness(image, x, y);
    }
  }
  return sums;
}

/** The brightness of each line between two edges: of its left half, of its right half, and of the brighter one. */
interface LineLevels {
  halves: Float64Array[];
  levels: Float64Array;
  /** The level of the brightest rows. */
  brightest: number;
}

function lineLevels(
  image: PixelImage,
  sums: Float64Array,
  left: number,
  width: number,
): LineLevels {
  const stride = image.width + 1;
  const half = Math.floor(width / 2);
  const halves = [
    new Float64Array(image.height),
    new Float64Array(image.height),
  ];
  // The border of the rune icons darkens a line in one half only, so the brighter half gives the level
  const levels = new Float64Array(image.height);
  for (let y = 0; y < image.height; y++) {
    const at = y * stride + left;
    const middle = sums[at + half];
    halves[0][y] = (middle - sums[at]) / half;
    halves[1][y] = (sums[at + width] - middle) / (width - half);
    levels[y] = Math.max(halves[0][y], halves[1][y]);
  }
  const brightest =
    Float64Array.from(levels).sort()[
      Math.floor((levels.length - 1) * PAPER_PERCENTILE)
    ];
  return { halves, levels, brightest };
}

/** Returns whether two spans are parts of one wrapped row, and not two rows. */
function inOneRow(
  levels: Float64Array,
  upper: Span,
  lower: Span,
  windowHeight: number,
): boolean {
  // The name can split the lower band too, so the joined spans can still be lower than a whole row
  const highest = (WRAPPED_HEIGHT + HEIGHT_TOLERANCE) * windowHeight;
  if (lower.end - upper.start > highest) return false;
  const paper = Math.max(mean(levels, upper), mean(levels, lower));
  const darkest = Math.min(...levels.subarray(upper.end, lower.start));
  return darkest >= DIVIDER_LEVEL * paper;
}

/** Returns the spans of lines whose two halves both reach `share` of the brightest rows. */
function paperSpans(
  { halves, levels, brightest }: LineLevels,
  share: number,
  windowHeight: number,
): Span[] {
  if (brightest < DARKEST_PAPER) return [];
  const paperLevel = brightest * share;
  const isPaper = (span: Span) =>
    halves.every((half) => mean(half, span) >= paperLevel);
  const spans: Span[] = [];
  let start = -1;
  for (let y = 0; y <= levels.length; y++) {
    const paper = y < levels.length && levels[y] >= paperLevel;
    if (paper && start === -1) start = y;
    if (!paper && start !== -1) {
      const previous = spans.at(-1);
      const span = { start, end: y };
      if (previous && inOneRow(levels, previous, span, windowHeight)) {
        previous.end = y;
      } else {
        spans.push(span);
      }
      start = -1;
    }
  }
  return spans.filter(isPaper);
}

/** Returns the longest list of spans with the height of a reward row that follow each other as the panel's rows do. */
function rowChain(spans: Span[], windowHeight: number): Span[] {
  const isRow = ({ start, end }: Span) =>
    [ROW_HEIGHT, WRAPPED_HEIGHT].some(
      (height) =>
        Math.abs((end - start) / windowHeight - height) <= HEIGHT_TOLERANCE,
    );
  let best: Span[] = [];
  let chain: Span[] = [];
  for (const span of spans) {
    if (span.end - span.start <= BORDER_HEIGHT * windowHeight) continue;
    const previous = chain.at(-1);
    if (!isRow(span)) {
      chain = [];
      continue;
    }
    if (previous && span.start - previous.end > LARGEST_GAP * windowHeight) {
      chain = [];
    }
    chain = [...chain, span];
    if (chain.length > best.length) best = chain;
  }
  return best;
}

/** Returns how much brighter the spans are inside their left and right edges than outside. */
function edgeContrast(
  image: PixelImage,
  spans: Span[],
  left: number,
  width: number,
): number {
  const at = (x: number, y: number) =>
    brightness(image, Math.max(0, Math.min(image.width - 1, x)), y);
  let sum = 0;
  let lines = 0;
  for (const { start, end } of spans) {
    for (let y = start; y < end; y++) {
      sum += at(left + 2, y) - at(left - 3, y);
      sum += at(left + width - 3, y) - at(left + width + 2, y);
      lines++;
    }
  }
  return lines === 0 ? 0 : sum / lines;
}

interface FoundRows {
  left: number;
  spans: Span[];
  contrast: number;
}

function linesOf({ spans }: FoundRows): number {
  return spans.reduce((sum, { start, end }) => sum + end - start, 0);
}

/** Returns the rows that cover the most lines, and of those that cover as many, the ones with the clearest edges. */
function mostRows(found: FoundRows[], windowHeight: number): FoundRows | null {
  const most = Math.max(...found.map(linesOf));
  const enough = most - SAME_ROWS * ROW_HEIGHT * windowHeight;
  return found
    .filter((rows) => linesOf(rows) >= enough)
    .reduce<FoundRows | null>(
      (best, rows) =>
        best === null || rows.contrast > best.contrast ? rows : best,
      null,
    );
}

/**
 * Returns the whole reward rows of an open Runeshape Combinations panel, from top to bottom, and none when the
 * image does not show the panel. `windowHeight` is the height of the game window in pixels of the image, and
 * `pictureLeft` the left edge of the game's picture in it.
 */
export function findPanelRows(
  image: PixelImage,
  windowHeight: number,
  pictureLeft = 0,
): PanelRow[] {
  const width = Math.round(ROW_WIDTH * windowHeight);
  const sums = brightnessSums(image);
  const best = new Map<number, FoundRows>();
  for (let left = pictureLeft; left + width <= image.width; left += LEFT_STEP) {
    const levels = lineLevels(image, sums, left, width);
    for (const share of PAPER_SHARES) {
      const spans = rowChain(
        paperSpans(levels, share, windowHeight),
        windowHeight,
      );
      if (spans.length === 0) continue;
      const contrast = edgeContrast(image, spans, left, width);
      if (contrast > (best.get(share)?.contrast ?? -Infinity)) {
        best.set(share, { left, spans, contrast });
      }
    }
  }
  const found = mostRows([...best.values()], windowHeight);
  if (found === null) return [];
  const { left, spans } = found;
  return spans.map(({ start, end }) => ({
    left,
    top: start,
    width,
    height: end - start,
    wrapped: (end - start) / windowHeight > (ROW_HEIGHT + WRAPPED_HEIGHT) / 2,
  }));
}
