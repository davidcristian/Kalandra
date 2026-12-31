import { describe, expect, it } from "vitest";
import { readGrayPng } from "@specs/web/expedition-prices/captures";
import { type Box, inkOf, type Shape } from "@/web/currency-flip/ink";
import { readRatioText } from "@/web/currency-flip/ratio-digits";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";

// The rows of ratios-<height>.png, drawn in the app's Fontin on the wood of a capture, at the game's size for that height
const DRAWN = [
  ...["1:320", "1:2", "2:1", "1:1", "1:3", "4:1", "1:7", "5:1", "1:11"],
  ...["10:1", "1:1.5", "1.25:1", "1:2.33", "3.4:1", "1:25", "26.5:1"],
  ...["1:299", "50:1", "1:1,234", "1,050:1", "1:0.5", "6:1", "1:8", "9:1"],
  ...["1:14.71", "117:1", "1:678.9", "45.6:1", "1:4,096"],
];
const LOWEST_LEVEL = 0.45;

/** Returns the picture with a ratio, the box of the ratio, and the places of its digits and signs in the picture. */
function drawn(height: number, ratio: string) {
  const image = readGrayPng(`../currency-flip/ratios-${height}.png`);
  const lines = image.height / DRAWN.length;
  const top = DRAWN.indexOf(ratio) * lines;
  const box = { left: 0, top, width: image.width, height: lines };
  const shapes = (inkOf(image, box, LOWEST_LEVEL)?.shapes() ?? [])
    .filter(({ bottom }) => bottom < lines * 0.8)
    .map((shape) => ({
      ...shape,
      top: shape.top + top,
      bottom: shape.bottom + top,
    }));
  return { image, box, shapes };
}

/** Returns the image with each pixel of an area as `level` makes it. */
function painted(
  image: PixelImage,
  { left, right, top, bottom }: Shape,
  level: (before: number) => number,
): PixelImage {
  const data = image.data.slice();
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const i = (y * image.width + x) * 4;
      data.fill(level(data[i]), i, i + 3);
    }
  }
  return { width: image.width, height: image.height, data };
}

describe("readRatioText", () => {
  it.each([1080, 1440, 2160])(
    "reads short ratios and decimal points in a game window of %i lines",
    (height) => {
      const read = DRAWN.map((ratio) => {
        const { image, box } = drawn(height, ratio);
        return readRatioText(image, box);
      });
      expect(read).toEqual(DRAWN);
    },
  );

  it("reads two digits that touch", () => {
    const { image, box, shapes } = drawn(1440, "1:299");
    const [first, second] = shapes.slice(-2);
    const gap = {
      left: first.right + 1,
      right: second.left - 1,
      top: first.top + 4,
      bottom: first.top + 7,
    };
    const touching = painted(image, gap, () => 130);

    const count = (picture: PixelImage) =>
      inkOf(picture, box, LOWEST_LEVEL)?.shapes().length;
    expect(count(touching)).toBe(Number(count(image)) - 1);
    expect(readRatioText(touching, box)).toBe("1:299");
  });

  // A lost point or digit makes another number of 1:2.33, which nothing after this can see
  const dark = () => 40;
  it.each<[string, (shapes: Shape[]) => Shape, (before: number) => number]>([
    [
      "the point is almost as dark as the wood",
      (shapes) => shapes[4],
      (before) => 40 + (before - 40) * 0.4,
    ],
    [
      "something covers the upper half of a digit",
      (shapes) => ({ ...shapes[5], bottom: shapes[5].top + 7 }),
      dark,
    ],
    [
      "something covers the middle of the last digit",
      (shapes) => ({
        ...shapes[6],
        top: shapes[6].top + 6,
        bottom: shapes[6].top + 9,
      }),
      dark,
    ],
  ])("returns null when %s", (_, areaOf, level) => {
    const { image, box, shapes } = drawn(1440, "1:2.33");
    expect(shapes).toHaveLength(7);

    expect(
      readRatioText(painted(image, areaOf(shapes), level), box),
    ).toBeNull();
  });

  it("does not take what is left of a digit as a point", () => {
    const { image, box, shapes } = drawn(1440, "1:299");
    const digit = shapes[4];
    const covered = { ...digit, bottom: digit.bottom - 3 };
    expect(readRatioText(painted(image, covered, dark), box)).toBeNull();
  });

  it("returns null when the edge of the box cuts a digit", () => {
    const { image, box, shapes } = drawn(1440, "50:1");
    const boxFrom = (left: number): Box => ({
      ...box,
      left,
      width: box.width - left,
    });
    expect(readRatioText(image, boxFrom(shapes[0].left - 1))).toBe("50:1");
    expect(readRatioText(image, boxFrom(shapes[0].left + 1))).toBeNull();
  });

  it("returns null for an empty box and one outside the picture", () => {
    const { image, box } = drawn(1440, "1:8");
    const empty = painted(
      image,
      { left: 0, right: image.width - 1, top: 0, bottom: image.height - 1 },
      dark,
    );
    expect(readRatioText(empty, box)).toBeNull();
    expect(readRatioText(image, { ...box, top: image.height })).toBeNull();
  });
});
