import type { PixelImage } from "@/web/stash-prices/cell-classifier";

/** Returns the picture as a video frame has it: each pixel keeps its brightness and gets the color of its 2 x 2 block. */
export function mixColors(
  image: PixelImage,
  right: number,
  down: number,
): PixelImage {
  const { width, height } = image;
  const at = (x: number, y: number) => (y * width + x) * 4;
  const light = (red: number, green: number, blue: number) =>
    0.2126 * red + 0.7152 * green + 0.0722 * blue;
  const blocks = new Map<string, number[]>();
  const blockOf = (x: number, y: number) =>
    `${Math.floor((x + right) / 2)},${Math.floor((y + down) / 2)}`;
  const each = (visit: (x: number, y: number) => void) => {
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) visit(x, y);
  };
  each((x, y) => {
    const sums = blocks.get(blockOf(x, y)) ?? [0, 0, 0, 0];
    [0, 1, 2].forEach((c) => (sums[c] += image.data[at(x, y) + c]));
    sums[3] += 1;
    blocks.set(blockOf(x, y), sums);
  });
  const data = new Uint8ClampedArray(image.data);
  each((x, y) => {
    const [red, green, blue] = image.data.subarray(at(x, y), at(x, y) + 3);
    const [r, g, b, count] = blocks.get(blockOf(x, y)) ?? [0, 0, 0, 1];
    const mixed = [r, g, b].map((sum) => sum / count);
    const brighter =
      light(red, green, blue) - light(mixed[0], mixed[1], mixed[2]);
    data.set(
      mixed.map((value) => value + brighter),
      at(x, y),
    );
  });
  return { width, height, data };
}
