import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CursorMover,
  IDLE_MS,
  MOVE_SCRIPT,
} from "../src/windowing/CursorMover";
import type { LineProgram } from "../src/windowing/line-program";

/** A screen at 175 % left of one at 100 %, whose corner is at 2560 real pixels. */
vi.mock("electron", () => ({
  screen: {
    getDisplayNearestPoint: ({ x }: { x: number }) => ({
      bounds: { x: x < 1463 ? 0 : 1463, y: 0 },
    }),
    dipToScreenPoint: ({ x, y }: { x: number; y: number }) => ({
      x: x === 1463 ? 2560 : x,
      y,
    }),
  },
}));

const PLATFORM = process.platform;
let inputs: string[];
let running: number;
let started: number;
let failure: Error | null;
let lines: string[];
let mouse: CursorMover;

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

/** Stands in for PowerShell: keeps each input, and answers it, or ends with `failure`. */
function start(): LineProgram {
  started += 1;
  running += 1;
  let ended = false;
  const stop = () => {
    if (!ended) running -= 1;
    ended = true;
  };
  return {
    get ended() {
      return ended;
    },
    ask: async (input) => {
      inputs.push(input);
      if (failure) {
        stop();
        throw failure;
      }
      return "done";
    },
    stop,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  onPlatform("win32");
  [inputs, lines] = [[], []];
  [running, started, failure] = [0, 0, null];
  mouse = new CursorMover({ write: (line) => lines.push(line) }, start);
});

afterEach(() => {
  onPlatform(PLATFORM);
  vi.useRealTimers();
});

describe("CursorMover", () => {
  it("moves the mouse from the real corner of its screen", async () => {
    expect(await mouse.move({ x: 700, y: 500 })).toBe(true);
    expect(await mouse.move({ x: 1563, y: 500.4 })).toBe(true);
    expect(inputs).toEqual(["700 500", "2660 500"]);
  });

  it("uses one program, which ends when it is idle", async () => {
    mouse.prepare();
    vi.advanceTimersByTime(IDLE_MS - 1);
    await mouse.move({ x: 1, y: 1 });
    vi.advanceTimersByTime(IDLE_MS - 1);
    expect([running, started]).toEqual([1, 1]);
    vi.advanceTimersByTime(1);
    expect(running).toBe(0);

    await mouse.move({ x: 1, y: 1 });
    expect(started).toBe(2);
  });

  it("says that it did not move the mouse after a failure, and tries again the next time", async () => {
    failure = new Error("the program ended with 1");
    expect(await mouse.move({ x: 1, y: 1 })).toBe(false);
    expect(lines).toEqual([
      "warn [CursorMover] Cannot move the mouse: PowerShell failed or timed out",
    ]);

    failure = null;
    expect(await mouse.move({ x: 1, y: 1 })).toBe(true);
  });

  it("starts nothing outside Windows", async () => {
    onPlatform("linux");
    mouse.prepare();
    expect(await mouse.move({ x: 1, y: 1 })).toBe(false);
    expect(started).toBe(0);
  });

  it("has a script without a double quote, which the command line would need escaped", () => {
    expect(MOVE_SCRIPT).not.toContain('"');
  });
});
