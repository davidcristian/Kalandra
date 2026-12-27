import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import type { GameFrame } from "@/web/screen-reading/game-frame";
import type { StashListing } from "@/web/stash-prices/stash-listings";
import type { Size } from "@/web/stash-prices/stash-grid";
import type { SyntheticItem } from "./synthetic-stash";

/** Returns the top left part of an image scaled as a canvas without smoothing scales it: each pixel from the nearest one. */
export function drawScaled(
  image: PixelImage,
  area: Size & { scale: number },
): PixelImage {
  const width = Math.max(1, Math.round(area.width * area.scale));
  const height = Math.max(1, Math.round(area.height * area.scale));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = Math.min(
      image.height - 1,
      Math.floor(((y + 0.5) * area.height) / height),
    );
    for (let x = 0; x < width; x++) {
      const across = Math.min(
        image.width - 1,
        Math.floor(((x + 0.5) * area.width) / width),
      );
      const source = (from * image.width + across) * 4;
      for (let channel = 0; channel < 4; channel++) {
        data[(y * width + x) * 4 + channel] = image.data[source + channel];
      }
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

/** A listing of the tab at a place, with only the fields a listing needs. */
export function placed(item: SyntheticItem): StashListing {
  const id = `item-${item.x}-${item.y}`;
  const stash = { name: "kalandra", x: item.x, y: item.y };
  return {
    id,
    itemId: id,
    name: "",
    typeLine: "Sapphire Ring",
    baseType: "Sapphire Ring",
    rarity: "Rare",
    stashName: stash.name,
    ...item,
    indexed: "2026-10-28T02:00:00Z",
    raw: {
      id,
      item: { id, w: item.w, h: item.h },
      listing: { indexed: "2026-10-28T02:00:00Z", stash },
    },
  };
}
