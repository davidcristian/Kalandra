import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CursorMover } from "../src/windowing/CursorMover";

const display = vi.hoisted(() => ({ isGone: false }));
/** A screen at 175 %, whose corner is at 100 real pixels. */
vi.mock("electron", () => ({
  screen: {
    dipToScreenPoint: ({ x, y }: { x: number; y: number }) => {
      if (display.isGone) throw new Error("no display");
      return { x: 100 + x * 1.75, y: y * 1.75 };
    },
  },
}));

const PLATFORM = process.platform;
let places: Array<[number, number]>;
let canMove: boolean;
let failure: Error | null;
let lines: string[];
let mouse: CursorMover;

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

beforeEach(() => {
  onPlatform("win32");
  [places, lines, canMove, failure] = [[], [], true, null];
  display.isGone = false;
  mouse = new CursorMover({ write: (line) => lines.push(line) }, async () => {
    if (failure) throw failure;
    return {
      setCursorPos: (x, y) => {
        places.push([x, y]);
        return canMove;
      },
    };
  });
});

afterEach(() => {
  onPlatform(PLATFORM);
});

describe("CursorMover", () => {
  it("moves the mouse to whole real pixels of the screen", async () => {
    expect(await mouse.move({ x: 10, y: 501 })).toBe(true);
    expect(places).toEqual([[118, 877]]);
    expect(lines).toEqual([]);
  });

  it("says that it did not move the mouse after a failure, and tries again the next time", async () => {
    canMove = false;
    expect(await mouse.move({ x: 1, y: 1 })).toBe(false);
    failure = new Error("not found");
    expect(await mouse.move({ x: 1, y: 1 })).toBe(false);
    display.isGone = true;
    expect(await mouse.move({ x: 1, y: 1 })).toBe(false);
    expect(lines).toEqual([
      "warn [CursorMover] Cannot move the mouse: Windows did not move it",
      "warn [CursorMover] Cannot move the mouse: not found",
      "warn [CursorMover] Cannot move the mouse: no display",
    ]);

    [canMove, failure, display.isGone] = [true, null, false];
    expect(await mouse.move({ x: 1, y: 1 })).toBe(true);
  });

  it("moves nothing outside Windows", async () => {
    onPlatform("linux");
    expect(await mouse.move({ x: 1, y: 1 })).toBe(false);
    expect(places).toEqual([]);
  });
});
