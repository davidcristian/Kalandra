import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHECK_MS,
  OverlayFocus,
  TAKE_BACK_GAP_MS,
} from "../src/windowing/OverlayFocus";

/** The desktop, whose game keeps the focus for the first `refusals` tries of the overlay. */
const desktop = vi.hoisted(() => ({
  steps: [] as string[],
  refusals: 0,
  gameHasFocus: true,
}));
vi.mock("electron-overlay-window", () => ({
  OverlayController: {
    get targetHasFocus() {
      return desktop.gameHasFocus;
    },
    activateOverlay: () => {
      desktop.steps.push("overlay");
      desktop.gameHasFocus = desktop.refusals > 0;
      desktop.refusals -= 1;
    },
  },
}));
vi.mock("uiohook-napi", () => ({
  uIOhook: {
    keyToggle: (key: string, toggle: string) => {
      desktop.steps.push(`${key} ${toggle}`);
    },
  },
  UiohookKey: { F24: "F24" },
}));

const PLATFORM = process.platform;
let lines: string[];
let isWanted: boolean;
let focus: OverlayFocus;

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

beforeEach(() => {
  vi.useFakeTimers();
  onPlatform("win32");
  Object.assign(desktop, { steps: [], refusals: 0, gameHasFocus: true });
  [lines, isWanted] = [[], true];
  focus = new OverlayFocus(
    { write: (line) => lines.push(line) },
    () => isWanted,
  );
});

afterEach(() => {
  onPlatform(PLATFORM);
  vi.useRealTimers();
});

describe("OverlayFocus", () => {
  it("sends Windows an input before it takes the focus, once when that works", async () => {
    focus.take();
    expect(desktop.steps).toEqual(["F24 up", "overlay"]);
    await vi.runAllTimersAsync();
    expect(desktop.steps).toHaveLength(2);
    expect(lines).toEqual([]);
  });

  it("tries again while the game keeps the focus", async () => {
    desktop.refusals = 2;
    focus.take();
    await vi.advanceTimersByTimeAsync(CHECK_MS * 2);
    expect(desktop.steps.filter((step) => step === "overlay")).toHaveLength(3);
    expect(desktop.gameHasFocus).toBe(false);
    await vi.runAllTimersAsync();
    expect(lines).toEqual([]);
  });

  it("gives up after five tries, and logs it", async () => {
    desktop.refusals = 100;
    focus.take();
    await vi.runAllTimersAsync();
    expect(desktop.steps.filter((step) => step === "overlay")).toHaveLength(5);
    expect(lines).toEqual([
      "warn [Overlay] The game kept the focus when the overlay opened",
    ]);
  });

  it("does not take the focus back from a user who returned to the game", async () => {
    focus.take();
    isWanted = false;
    desktop.gameHasFocus = true;
    await vi.runAllTimersAsync();
    expect(desktop.steps).toHaveLength(2);
  });

  it("takes the focus back once in a while, and leaves it to a game that gets it again at once", async () => {
    expect(focus.takeBack()).toBe(true);
    await vi.advanceTimersByTimeAsync(TAKE_BACK_GAP_MS - 1);
    expect(focus.takeBack()).toBe(false);
    expect(desktop.steps.filter((step) => step === "overlay")).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(focus.takeBack()).toBe(true);
  });

  it("sends no input outside Windows", () => {
    onPlatform("linux");
    focus.take();
    expect(desktop.steps).toEqual(["overlay"]);
  });
});
