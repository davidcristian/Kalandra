import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import {
  type Box,
  heightOf,
  type Ink,
  inkOf,
  type Shape,
  widthOf,
} from "./ink";

const COLUMNS = 8;
const ROWS = 12;
/**
 * The digits 0 to 9 of the game's font, Fontin SmallCaps, each stretched to 8 x 12 cells of 0 (empty) to f (full), and
 * its width as a share of its height.
 */
const DIGITS = [
  {
    width: 0.68,
    shape:
      "007deb2009d59fd14f400af79e0003fbdb0000eefa0000cf" +
      "fb0000ceed0000cccf2001f97f8005f31ee43d8003cfd600",
  },
  {
    width: 0.47,
    shape:
      "00016ae727cffffbac953efb00000bfb00000cfb00000cfb" +
      "00000cfb00000cfb00000cfb00000cfb00000cfb00000dfd",
  },
  {
    width: 0.64,
    shape:
      "29ded920ce419fd086001ff400000df400000ee100005f80" +
      "0000dc100008e200006e300005d300005e766667fffffffa",
  },
  {
    width: 0.55,
    shape:
      "18ddeb508f502df4250009f700001dd20003ca100008dfa2" +
      "00000bfb000005ff000005fd00000bf70005ce708cdb7100",
  },
  {
    width: 0.67,
    shape:
      "00006f200003ef20000c9f1000887f1002d17f100a707f10" +
      "3e107f109c77bf88abbbdfc800007f2000007f2000007f30",
  },
  {
    width: 0.51,
    shape:
      "1bcccccb3f8777624f1000006f1000006defd9200002afe4" +
      "00000cfc000008ff000009fd00002ef50016de608cdb7100",
  },
  {
    width: 0.59,
    shape:
      "003beeb304fb31351ed000007f600000bf347720df878ef5" +
      "ef0004fcef1000fecf3000ed8f7001f91ee208e203beda20",
  },
  {
    width: 0.62,
    shape:
      "ccccccca4acdcbf8000008f100001e9000007f200000ea00" +
      "0006f400000cb000004f400000bc000003f500000bb00000",
  },
  {
    width: 0.59,
    shape:
      "04bdeb304f6009e19f2004f38f9006c01dfb6b2001cff700" +
      "08a6efa17c002df9d70002fee80000fcae501ae418deda20",
  },
  {
    width: 0.58,
    shape:
      "02adeb302e702de29f1006f8de0003fcfe0001fedf4000fe" +
      "5fe878fd037743fb000007f700001de18413bf403beeb300",
  },
];
// How much worse the next digit must be
const MIN_LEAD = 0.06;
// At the lowest level two digits can touch in a small window, and at the highest a thin one falls apart
const EDGES = [0.45, 0.6, 0.75];
/**
 * The largest point and comma, and the largest space between the digits beside them, as shares of the height of a digit.
 * What is left of a digit that something covers is higher, or leaves a wider space.
 */
const SIGN = { width: 0.4, point: 0.3, comma: 0.45, space: 0.8 };

/** Returns the largest mean difference from its digit that a shape can have. The smaller it is, the more it is blurred. */
const maxDifference = (height: number) => Math.min(0.27, 0.05 + 2.6 / height);

/** Returns the digit that a shape is, or null when it is none or could be two. */
function digitOf(ink: Ink, shape: Shape): string | null {
  const cells = ink.cells(shape, COLUMNS, ROWS);
  const share = widthOf(shape) / heightOf(shape);
  const [best, next] = DIGITS.map((digit, value) => {
    const off = cells.reduce(
      (sum, cell, i) =>
        sum + Math.abs(cell - Number.parseInt(digit.shape[i], 16) / 15),
      0,
    );
    const difference = off / cells.length + Math.abs(share - digit.width) / 2;
    return { value, difference };
  }).sort((a, b) => a.difference - b.difference);
  const isSure =
    best.difference <= maxDifference(heightOf(shape)) &&
    next.difference - best.difference >= MIN_LEAD;
  return isSure ? String(best.value) : null;
}

/** The line of a ratio: its shapes from the left, the height of its tallest digit, and where the digits stand. */
interface TextRow {
  text: Shape[];
  tallest: number;
  baseline: number;
}

const isDigit = (shape: Shape, { tallest }: TextRow) =>
  heightOf(shape) > tallest / 2;

/** Returns the row of the digits, or null without one, or when a digit or a point could be lost. */
function rowOf(ink: Ink): TextRow | null {
  const shapes = ink.shapes();
  const whole = shapes.filter((shape) => !ink.isCut(shape));
  const tallest = Math.max(...whole.map(heightOf));
  const digits = whole.filter((shape) => heightOf(shape) > tallest / 2);
  if (digits.length === 0) return null;
  const top = Math.min(...digits.map((digit) => digit.top));
  const baseline = Math.min(...digits.map(({ bottom }) => bottom));
  const { left } = digits[0];
  const { right } = digits[digits.length - 1];
  const points = { left, right, top: baseline - Math.floor(tallest / 4) };
  if (ink.hasFaintPoint({ ...points, bottom: baseline })) return null;
  // The line below the ratio leaves small shapes under the digits
  const text = shapes.filter(
    (shape) =>
      shape.top <= baseline &&
      shape.bottom >= top &&
      shape.right >= left - tallest &&
      shape.left <= right + tallest,
  );
  return text.some((shape) => ink.isCut(shape))
    ? null
    : { text, tallest, baseline };
}

/** Returns the point or comma that a shape between two digits is, or null when it is neither. */
function signOf(row: TextRow, index: number): string | null {
  const { text, tallest, baseline } = row;
  const shape = text[index];
  const [before, after] = [text.at(index - 1), text.at(index + 1)];
  if (index === 0 || !before || !after) return null;
  const isBetween =
    isDigit(before, row) &&
    isDigit(after, row) &&
    after.left - before.right <= SIGN.space * tallest + 1;
  if (!isBetween || widthOf(shape) > SIGN.width * tallest) return null;
  const height = heightOf(shape) / tallest;
  const below = (shape.bottom - baseline) / tallest;
  if (below > 0.1) return height <= SIGN.comma ? "," : null;
  return height <= SIGN.point && below >= -0.25 ? "." : null;
}

/** Returns the text of the shapes, or null when a part of it is no digit, point, comma or colon. */
function textOf(ink: Ink): string | null {
  const row = rowOf(ink);
  if (row === null) return null;
  const { text, tallest } = row;
  const isDot = (shape: Shape) => heightOf(shape) <= SIGN.point * tallest;
  let ratio = "";
  for (let i = 0; i < text.length; i++) {
    const shape = text[i];
    const next = text.at(i + 1);
    const isColon =
      next && isDot(shape) && isDot(next) && next.left <= shape.right;
    const sign = isDigit(shape, row)
      ? digitOf(ink, shape)
      : isColon
        ? ":"
        : signOf(row, i);
    if (sign === null) return null;
    ratio += sign;
    if (isColon) i += 1;
  }
  return ratio;
}

/**
 * Returns the text of a market ratio, such as `1:2.33`, or null when it is not sure. The text recognition of Windows
 * finds nothing in a text as short as `1 : 2`, and leaves out decimal points.
 */
export function readRatioText(image: PixelImage, box: Box): string | null {
  for (const edge of EDGES) {
    const ink = inkOf(image, box, edge);
    const text = ink && textOf(ink);
    if (text) return text;
  }
  return null;
}
