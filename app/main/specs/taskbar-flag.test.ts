import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LineProgram } from "../src/windowing/line-program";
import { FLAG_SCRIPT, showTaskbarBeside } from "../src/windowing/taskbar-flag";

const PLATFORM = process.platform;
let answer: string | Error;
let started: string[];
let inputs: string[];
let running: number;
let lines: string[];

/** Stands in for PowerShell: keeps each input, and answers it or fails. */
function start(program: string, args: readonly string[]): LineProgram {
  started.push(program, ...args);
  running += 1;
  return {
    ended: false,
    ask: async (input) => {
      inputs.push(input);
      if (answer instanceof Error) throw answer;
      return answer;
    },
    stop: () => {
      running -= 1;
    },
  };
}

async function show(platform: NodeJS.Platform, handle = 0x1a2b3cn) {
  Object.defineProperty(process, "platform", { value: platform });
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(handle);
  const overlay = { getNativeWindowHandle: () => bytes };
  await showTaskbarBeside(overlay, { write: (l) => lines.push(l) }, start);
}

beforeEach(() => {
  [answer, started, inputs, running, lines] = ["True", [], [], 0, []];
});

afterEach(() => {
  Object.defineProperty(process, "platform", { value: PLATFORM });
});

describe("showTaskbarBeside", () => {
  it("gives the handle of the overlay to the PowerShell of Windows, and ends it", async () => {
    await show("win32");

    expect(started[0]).toMatch(/System32\\WindowsPowerShell\\v1.0/i);
    expect(started.at(-1)).toBe(FLAG_SCRIPT);
    expect(inputs).toEqual(["1715004"]);
    expect(running).toBe(0);
    expect(lines).toEqual([]);
  });

  it.each([
    ["False", "Windows did not set the flag"],
    [new Error("the program ended with 1"), "the program ended with 1"],
  ])(
    "writes to the log that %s left the taskbar as it was",
    async (given, reason) => {
      answer = given;
      await show("win32");

      expect(lines).toEqual([
        `warn [Overlay] The taskbar can stay behind the game: ${reason}`,
      ]);
      expect(running).toBe(0);
    },
  );

  it.each(["linux", "darwin"] as const)(
    "starts nothing on %s",
    async (platform) => {
      await show(platform);
      expect(started).toEqual([]);
    },
  );

  it.runIf(PLATFORM === "win32")(
    "runs in the real PowerShell, which sets no flag on a window that does not exist",
    async () => {
      const bytes = Buffer.alloc(8);
      bytes.writeBigUInt64LE(0n);
      const overlay = { getNativeWindowHandle: () => bytes };
      await showTaskbarBeside(overlay, { write: (l) => lines.push(l) });

      expect(lines).toEqual([
        "warn [Overlay] The taskbar can stay behind the game: Windows did not set the flag",
      ]);
    },
    20_000,
  );
});
