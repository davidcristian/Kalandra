import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TextReading } from "@ipc/text-reading";
import { FakeScreen } from "@specs/web/stash-prices/fake-capture";
import type { TextImage } from "@/web/expedition-prices/reward-text-image";
import {
  createRewardWatcher,
  FRAME_MS,
  FRAMES_TO_CHANGE,
  FRAMES_TO_CLOSE,
  IDLE_FRAMES,
  RETRY_MS,
} from "@/web/expedition-prices/reward-watcher";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import type { Viewport } from "@/web/stash-prices/stash-grid";
import {
  controllerRows,
  gameWindow,
  type PanelCapture,
  recognize,
  shortRows,
  wrappedRows,
} from "./captures";

/** The frames after which an open panel is read: the watcher finds it, and sees it again in the next one. */
const TO_READ = IDLE_FRAMES + 1;
const GAME = gameWindow(998, null);
const SHORT = shortRows();
const OPEN = gameWindow(998, SHORT.image, 30, 120);

class FakeGame {
  readonly screen = new FakeScreen();
  readonly images: TextImage[] = [];
  readonly logged: string[] = [];
  texts = SHORT.rewards;
  result: TextReading | Error | null = null;
  wanted = true;
  viewport: Viewport = { width: 1774, height: 998, dpr: 1 };
  /** While set, a reading waits until `answer()`. */
  hold = false;
  answer: () => void = () => {};

  watcher = createRewardWatcher({
    wanted: () => this.wanted,
    viewport: () => this.viewport,
    openCapture: this.screen.openCapture,
    readText: async (image) => {
      this.images.push(image);
      const { result, texts } = this;
      if (this.hold) {
        await new Promise<void>((resolve) => {
          this.answer = resolve;
        });
      }
      if (result instanceof Error) throw result;
      return result ?? { lines: recognize(image, texts) };
    },
    log: (message) => {
      this.logged.push(message);
    },
  });

  async show(frame: PixelImage, frames: number) {
    this.screen.frame = frame;
    await vi.advanceTimersByTimeAsync(frames * FRAME_MS);
  }

  /** The rewards as the panel writes them. */
  get rewards(): string[] {
    return this.watcher.state.rewards.map(({ reward: { quantity, name } }) =>
      quantity === null ? name : `${quantity}x ${name}`,
    );
  }
}

let game: FakeGame;

beforeEach(async () => {
  vi.useFakeTimers();
  game = new FakeGame();
  game.watcher.update();
  await game.show(GAME, 1);
});

afterEach(() => {
  game.wanted = false;
  game.watcher.update();
  vi.useRealTimers();
});

describe("createRewardWatcher", () => {
  it("reads a frame without the panel 5 times a second, and one with it 10 times", async () => {
    const { screen } = game;
    let reads = 0;
    const watcher = createRewardWatcher({
      wanted: () => true,
      viewport: () => game.viewport,
      openCapture: async () => {
        const source = await screen.openCapture();
        return {
          ...source,
          read: (area) => {
            reads++;
            return source.read(area);
          },
        };
      },
      readText: async () => await Promise.resolve({ lines: [] }),
      log: () => {},
    });
    watcher.update();
    await game.show(GAME, 10);
    expect(reads).toBe(5);

    await game.show(OPEN, TO_READ);
    reads = 0;
    await game.show(OPEN, 10);
    expect(reads).toBe(10);
  });

  it("reads the panel once after 2 frames in a row show it, and never the game without it", async () => {
    await game.show(GAME, 4);
    expect(game.images).toHaveLength(0);

    await game.show(OPEN, 1);
    expect(game.images).toHaveLength(0);
    await game.show(OPEN, 5);

    expect(game.images).toHaveLength(1);
    expect(game.rewards).toEqual(SHORT.rewards);
  });

  it.each<[string, () => PanelCapture, Viewport]>([
    ["short", shortRows, { width: 1774, height: 998, dpr: 1 }],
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
      game.viewport = viewport;
      game.texts = rewards;

      await game.show(gameWindow(windowHeight, image, 60, 250), TO_READ);

      expect(game.rewards).toEqual(rewards);
      const [first] = game.watcher.state.rewards;
      const scale = viewport.dpr;
      expect(first.top).toBeGreaterThan(250 / scale);
      expect(first.top).toBeLessThan(270 / scale);
      expect(first.left).toBeGreaterThan(55 / scale);
      expect(first.left).toBeLessThan(75 / scale);
      expect(first.width).toBeCloseTo((windowHeight * 0.456) / scale, -1);
    },
  );

  it("places the rewards of a windowed game, whose frame has a white title bar", async () => {
    const TITLE_LINES = 31;
    const { width, height, data } = OPEN;
    const windowed = new Uint8ClampedArray(
      width * (height + TITLE_LINES) * 4,
    ).fill(243);
    windowed.set(data, width * TITLE_LINES * 4);

    await game.show(OPEN, TO_READ);
    const [first] = game.watcher.state.rewards;
    await game.show(GAME, FRAMES_TO_CLOSE);
    await game.show(
      { width, height: height + TITLE_LINES, data: windowed },
      TO_READ,
    );

    expect(game.rewards).toEqual(SHORT.rewards);
    const [inWindow] = game.watcher.state.rewards;
    expect(Math.abs(inWindow.top - first.top)).toBeLessThan(3);
    expect(Math.abs(inWindow.left - first.left)).toBeLessThan(3);
  });

  it("sends only the text of the rewards to be read: no rune and nothing of the game around the panel", async () => {
    await game.show(OPEN, TO_READ);

    const [{ width, height, data }] = game.images;
    expect(height).toBeLessThan(320);
    // The runes end at 224 pixels and the shortest text starts at 233 pixels from the left edge
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (x < 226 || x > 492) expect(data[(y * width + x) * 4]).toBe(255);
      }
    }
  });

  it("removes the rewards after 3 frames without the panel, and reads it again when it opens again", async () => {
    await game.show(OPEN, TO_READ);
    await game.show(GAME, FRAMES_TO_CLOSE - 1);
    expect(game.rewards).toEqual(SHORT.rewards);
    await game.show(GAME, 1);
    expect(game.rewards).toEqual([]);

    await game.show(OPEN, TO_READ);
    expect(game.rewards).toEqual(SHORT.rewards);
    expect(game.images).toHaveLength(2);
  });

  it("reads the panel again when its rows move, as when the player scrolls", async () => {
    await game.show(OPEN, TO_READ);
    const moved = gameWindow(998, SHORT.image, 30, 150);

    await game.show(moved, FRAMES_TO_CHANGE);

    expect(game.images).toHaveLength(2);
    expect(game.rewards).toEqual(SHORT.rewards);
  });

  it("removes the prices while the rows keep moving", async () => {
    await game.show(OPEN, TO_READ);
    for (const top of [130, 140]) {
      await game.show(gameWindow(998, SHORT.image, 30, top), 1);
    }

    expect(game.rewards).toEqual([]);
    expect(game.images).toHaveLength(1);
  });

  it("keeps the prices when single frames show other rows", async () => {
    await game.show(OPEN, TO_READ);
    const odd = gameWindow(998, SHORT.image, 30, 150);
    for (let i = 0; i < 3; i++) {
      await game.show(odd, 1);
      expect(game.rewards).toEqual(SHORT.rewards);
      await game.show(OPEN, 1);
      expect(game.rewards).toEqual(SHORT.rewards);
    }

    expect(game.images).toHaveLength(1);
  });

  it("drops a reading that ends after the panel closed", async () => {
    game.hold = true;
    await game.show(OPEN, TO_READ);
    await game.show(GAME, FRAMES_TO_CLOSE);

    game.answer();
    await vi.advanceTimersByTimeAsync(0);

    expect(game.rewards).toEqual([]);
  });

  it("captures only while it is wanted", async () => {
    await game.show(OPEN, TO_READ);
    game.wanted = false;
    game.watcher.update();

    expect(game.screen).toMatchObject({ opened: 1, closed: 1 });
    expect(game.rewards).toEqual([]);

    game.wanted = true;
    game.watcher.update();
    game.watcher.update();
    await game.show(OPEN, TO_READ);
    expect(game.screen.opened).toBe(2);
    expect(game.rewards).toEqual(SHORT.rewards);
  });

  it("closes a capture that main grants after it is no longer wanted", async () => {
    game.wanted = false;
    game.watcher.update();
    game.screen.holdRequests = true;
    game.wanted = true;
    game.watcher.update();
    game.wanted = false;
    game.watcher.update();

    game.screen.answer();
    await vi.advanceTimersByTimeAsync(0);

    expect(game.screen).toMatchObject({ opened: 2, closed: 2 });
  });

  it.each<[string, string, () => void]>([
    ["the capture ends", "the capture ended", () => (game.screen.ended = true)],
    [
      "a frame cannot be read",
      "no canvas",
      () => (game.screen.readFailure = new Error("no canvas")),
    ],
    [
      "Windows cannot read text",
      "no language",
      () => (game.result = { error: "no language" }),
    ],
    [
      "the image cannot be sent",
      "no 2D canvas",
      () => (game.result = new Error("no 2D canvas")),
    ],
  ])(
    "stops for 30 seconds and logs it once when %s",
    async (_, message, breakIt) => {
      breakIt();
      await game.show(OPEN, TO_READ + 1);

      expect(game.screen.closed).toBe(1);
      expect(game.rewards).toEqual([]);
      await vi.advanceTimersByTimeAsync(RETRY_MS + 4 * FRAME_MS);
      expect(game.screen.opened).toBeGreaterThan(1);
      expect(game.logged).toEqual([
        `Expedition prices stopped for 30 seconds: ${message}`,
      ]);

      game.screen.ended = false;
      game.screen.readFailure = null;
      game.result = null;
      await vi.advanceTimersByTimeAsync(RETRY_MS + 4 * FRAME_MS);
      expect(game.rewards).toEqual(SHORT.rewards);
    },
  );

  it("stops for 30 seconds when main refuses the capture", async () => {
    const refused = new FakeGame();
    refused.screen.failure = new Error("Permission denied");
    refused.watcher.update();
    await vi.advanceTimersByTimeAsync(0);

    expect(refused.logged).toEqual([
      "Expedition prices stopped for 30 seconds: Permission denied",
    ]);
    refused.wanted = false;
    refused.watcher.update();
    game.wanted = false;
    game.watcher.update();
    await vi.advanceTimersByTimeAsync(2 * RETRY_MS);
    expect(refused.screen.opened).toBe(1);
  });
});
