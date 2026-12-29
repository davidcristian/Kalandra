import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import type { GameFrame } from "@/web/screen-reading/game-frame";
import type { Size } from "@/web/stash-prices/stash-grid";

/** Returns the top left part of an image scaled as a canvas without smoothing scales it: each pixel from the nearest one. */
export function drawScaled(
  image: PixelImage,
  area: Size & { scale: number },
): PixelImage {
  const width = Math.max(1, Math.round(area.width * area.scale));
  const height = Math.max(1, Math.round(area.height * area.scale));
  const data = new Uint8ClampedArray(width * height * 4);
  const columns = Array.from(
    { length: width },
    (_, x) =>
      Math.min(image.width - 1, Math.floor(((x + 0.5) * area.width) / width)) *
      4,
  );
  for (let y = 0; y < height; y++) {
    const from = Math.min(
      image.height - 1,
      Math.floor(((y + 0.5) * area.height) / height),
    );
    for (let x = 0; x < width; x++) {
      const source = from * image.width * 4 + columns[x];
      const to = (y * width + x) * 4;
      data[to] = image.data[source];
      data[to + 1] = image.data[source + 1];
      data[to + 2] = image.data[source + 2];
      data[to + 3] = image.data[source + 3];
    }
  }
  return { width, height, data };
}

/** Returns an image as a picture of the game window. */
export function fakeFrame(image: PixelImage): GameFrame {
  return {
    size: { width: image.width, height: image.height },
    read: (area) => drawScaled(image, area),
  };
}
