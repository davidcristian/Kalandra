import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CursorHold, IDLE_MS } from "../src/windowing/CursorHold";
import { CURSOR_SCRIPT } from "../src/windowing/cursor-script";
import type { LineProgram } from "../src/windowing/line-program";

const PLATFORM = process.platform;
let inputs: string[];
let running: number;
let started: number;
let failure: Error | null;
let lines: string[];
let mouse: CursorHold;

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
  mouse = new CursorHold({ write: (line) => lines.push(line) }, start);
});

afterEach(() => {
  onPlatform(PLATFORM);
  vi.useRealTimers();
});

describe("CursorHold", () => {
  it("holds and frees the mouse with one program, which ends when it is idle", async () => {
    mouse.prepare();
    expect(running).toBe(1);
    await mouse.hold();
    await mouse.free();
    expect(inputs).toEqual(["hold", "free"]);

    vi.advanceTimersByTime(IDLE_MS - 1);
    await mouse.hold();
    vi.advanceTimersByTime(IDLE_MS - 1);
    expect(running).toBe(1);
    vi.advanceTimersByTime(1);
    expect(running).toBe(0);

    await mouse.hold();
    expect(started).toBe(2);
  });

  it("goes on without a hold after a failure, and logs it once", async () => {
    failure = new Error("the program ended with 1");
    await mouse.hold();
    await mouse.free();
    await mouse.hold();

    expect(started).toBe(1);
    expect(lines).toEqual([
      "warn [CursorHold] Cannot keep the mouse at its place: PowerShell failed or timed out",
    ]);
  });

  it("starts nothing outside Windows", async () => {
    onPlatform("linux");
    await mouse.hold();
    await mouse.free();
    expect(started).toBe(0);
  });

  it("has a script without a double quote, which the command line would need escaped", () => {
    expect(CURSOR_SCRIPT).not.toContain('"');
  });
});
