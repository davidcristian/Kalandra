import { beforeAll, describe, expect, it } from "vitest";
import type { TextReading } from "@ipc/text-reading";
import { fakeFrame } from "@specs/web/stash-prices/fake-capture";
import type { TextImage } from "@/web/expedition-prices/reward-text-image";
import { init } from "@/assets/data";
import { setupTests } from "@specs/vitest.setup";
import { readRewards } from "@/web/expedition-prices/reward-reader";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import type { Viewport } from "@/web/stash-prices/stash-grid";
import {
  controllerRows,
  gameWindow,
  germanRows,
  type PanelCapture,
  recognize,
  shortRows,
  wrappedRows,
} from "./captures";

const VIEW: Viewport = { width: 1774, height: 998, dpr: 1 };
const SHORT = shortRows();
const OPEN = gameWindow(998, SHORT.image, 30, 120);

/** Reads a picture of the game in which Windows recognizes `texts`, and keeps the images that were read. */
async function read(
  image: PixelImage,
  texts = SHORT.rewards,
  viewport = VIEW,
  result?: TextReading,
) {
  const images: TextImage[] = [];
  const rewards = await readRewards(
    fakeFrame(image),
    viewport,
    async (text) => {
      images.push(text);
      return result ?? { lines: recognize(text, texts) };
    },
  );
  const names = rewards.map(({ reward: { quantity, name } }) =>
    quantity === null ? name : `${quantity}x ${name}`,
  );
  return { rewards, names, images };
}

beforeAll(async () => {
  setupTests();
  await init("en");
});

describe("readRewards", () => {
  it.each<[string, () => PanelCapture, Viewport]>([
    ["short", shortRows, VIEW],
    ["in German", germanRows, { width: 1998, height: 1124, dpr: 1 }],
    [
      "with a controller",
      controllerRows,
      { width: 1998, height: 1124, dpr: 1 },
    ],
    [
      "wrapped, in a 4K window",
      wrappedRows,
      { width: 2560, height: 1440, dpr: 1.5 },
    ],
  ])(
    "places the rewards over the rows of the game: %s",
    async (_, capture, viewport) => {
      const { image, windowHeight, rewards } = capture();
      const { names, rewards: found } = await read(
        gameWindow(windowHeight, image, 60, 250),
        rewards,
        viewport,
      );

      expect(names).toEqual(rewards);
      const [first] = found;
      const scale = viewport.dpr;
      expect(first.top).toBeGreaterThan(250 / scale);
      expect(first.top).toBeLessThan(270 / scale);
      expect(first.left).toBeGreaterThan(55 / scale);
      expect(first.left).toBeLessThan(75 / scale);
      expect(first.width).toBeCloseTo((windowHeight * 0.456) / scale, -1);
    },
  );

  it("places the rewards of a windowed game, whose picture has a white title bar", async () => {
    const TITLE_LINES = 31;
    const { width, height, data } = OPEN;
    const windowed = new Uint8ClampedArray(
      width * (height + TITLE_LINES) * 4,
    ).fill(243);
    windowed.set(data, width * TITLE_LINES * 4);

    const full = await read(OPEN);
    const inWindow = await read({
      width,
      height: height + TITLE_LINES,
      data: windowed,
    });

    expect(inWindow.names).toEqual(SHORT.rewards);
    const [a, b] = [full.rewards[0], inWindow.rewards[0]];
    expect(Math.abs(a.top - b.top)).toBeLessThan(3);
    expect(Math.abs(a.left - b.left)).toBeLessThan(3);
  });

  it("places the rewards of a 32:9 window, which has black bars with a frame counter beside the picture", async () => {
    const BAR = 577;
    const width = 3549;
    const wide = new Uint8ClampedArray(width * OPEN.height * 4);
    for (let y = 0; y < OPEN.height; y++) {
      const line = y * OPEN.width * 4;
      wide.set(
        OPEN.data.subarray(line, line + OPEN.width * 4),
        (y * width + BAR) * 4,
      );
      if (y < 20) wide.fill(230, y * width * 4, (y * width + 200) * 4);
    }

    const full = await read(OPEN);
    const inWide = await read(
      { width, height: OPEN.height, data: wide },
      SHORT.rewards,
      { width, height: OPEN.height, dpr: 1 },
    );

    expect(inWide.names).toEqual(SHORT.rewards);
    const [a, b] = [full.rewards[0], inWide.rewards[0]];
    expect(Math.abs(a.top - b.top)).toBeLessThan(3);
    expect(Math.abs(a.left + BAR - b.left)).toBeLessThan(4);
  });

  it("sends only the text of the rewards to be read: no rune and nothing of the game around the panel", async () => {
    const { images } = await read(OPEN);

    expect(images).toHaveLength(1);
    const [{ width, height, data }] = images;
    expect(height).toBeLessThan(320);
    // The runes end at 224 pixels and the shortest text starts at 233 pixels from the left edge
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (x < 226 || x > 492) expect(data[(y * width + x) * 4]).toBe(255);
      }
    }
  });

  it("reads no text in a game without the panel", async () => {
    const { rewards, images } = await read(gameWindow(998, null));

    expect(rewards).toEqual([]);
    expect(images).toEqual([]);
  });

  it("fails when Windows cannot read text", async () => {
    await expect(
      read(OPEN, [], VIEW, { error: "no language" }),
    ).rejects.toThrow("no language");
  });
});
