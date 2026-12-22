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
// A wrapped row has a thin dark line between its two bands, and two rows have at least twice that between them
const DIVIDER = 0.0035;

// The brightest rows must reach this level, and a paper row this share of them, from 0 to 255
const DARKEST_PAPER = 90;
const PAPER_SHARE = 0.68;
const PAPER_PERCENTILE = 0.97;
const LEFT_STEP = 2;

/** The part of the game window that can show the panel, as shares of the window's height. */
export const PANEL_AREA = { width: 0.62, height: 0.8 };

interface Span {
  start: number;
  end: number;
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

/** Returns the bright spans between `left` and `left + width` whose two halves are both paper. */
function paperSpans(
  image: PixelImage,
  sums: Float64Array,
  left: number,
  width: number,
  divider: number,
): Span[] {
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
  if (brightest < DARKEST_PAPER) return [];
  const paperLevel = brightest * PAPER_SHARE;
  const isPaper = ({ start, end }: Span) =>
    halves.every(
      (half) =>
        half.subarray(start, end).reduce((sum, level) => sum + level, 0) >=
        paperLevel * (end - start),
    );
  const spans: Span[] = [];
  let start = -1;
  for (let y = 0; y <= levels.length; y++) {
    const paper = y < levels.length && levels[y] >= paperLevel;
    if (paper && start === -1) start = y;
    if (!paper && start !== -1) {
      const previous = spans.at(-1);
      if (previous && start - previous.end <= divider) previous.end = y;
      else spans.push({ start, end: y });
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

/**
 * Returns the whole reward rows of an open Runeshape Combinations panel, from top to bottom, and none when the
 * image does not show the panel. `windowHeight` is the height of the game window in pixels of the image.
 */
export function findPanelRows(
  image: PixelImage,
  windowHeight: number,
): PanelRow[] {
  const width = Math.round(ROW_WIDTH * windowHeight);
  const sums = brightnessSums(image);
  let best: { left: number; spans: Span[]; contrast: number } | null = null;
  for (let left = 0; left + width <= image.width; left += LEFT_STEP) {
    const spans = rowChain(
      paperSpans(image, sums, left, width, DIVIDER * windowHeight),
      windowHeight,
    );
    if (spans.length === 0) continue;
    const contrast = edgeContrast(image, spans, left, width);
    if (best === null || contrast > best.contrast) {
      best = { left, spans, contrast };
    }
  }
  if (best === null) return [];
  const { left, spans } = best;
  return spans.map(({ start, end }) => ({
    left,
    top: start,
    width,
    height: end - start,
    wrapped: (end - start) / windowHeight > (ROW_HEIGHT + WRAPPED_HEIGHT) / 2,
  }));
}
