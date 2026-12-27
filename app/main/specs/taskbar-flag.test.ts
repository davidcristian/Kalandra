import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { showTaskbarBeside } from "../src/windowing/taskbar-flag";

const PLATFORM = process.platform;
let isSet: boolean;
let failure: Error | null;
let flags: Array<[bigint, string, number]>;
let lines: string[];

function windowWith(handle: bigint) {
  const bytes = Buffer.alloc(8);
  bytes.writeBigInt64LE(handle);
  return { getNativeWindowHandle: () => bytes };
}

const logger = { write: (line: string) => lines.push(line) };

async function show(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
  await showTaskbarBeside(windowWith(0x1a2b3cn), logger, async () => {
    if (failure) throw failure;
    return {
      setProp: (...flag) => {
        flags.push(flag);
        return isSet;
      },
    };
  });
}

beforeEach(() => {
  [isSet, failure, flags, lines] = [true, null, [], []];
});

afterEach(() => {
  Object.defineProperty(process, "platform", { value: PLATFORM });
});

describe("showTaskbarBeside", () => {
  it("sets the flag of Windows on the overlay", async () => {
    await show("win32");
    expect(flags).toEqual([[0x1a2b3cn, "NonRudeHWND", 1]]);
    expect(lines).toEqual([]);
  });

  it("writes to the log why the taskbar stays as it was", async () => {
    isSet = false;
    await show("win32");
    failure = new Error("not found");
    await show("win32");
    expect(lines).toEqual([
      "warn [Overlay] The taskbar can stay behind the game: Windows did not set the flag",
      "warn [Overlay] The taskbar can stay behind the game: not found",
    ]);
  });

  it.each(["linux", "darwin"] as const)(
    "sets nothing on %s",
    async (platform) => {
      await show(platform);
      expect(flags).toEqual([]);
    },
  );

  it.runIf(PLATFORM === "win32")(
    "calls the real Windows, which sets no flag on a window that does not exist",
    async () => {
      await showTaskbarBeside(windowWith(0n), logger);
      expect(lines).toEqual([
        "warn [Overlay] The taskbar can stay behind the game: Windows did not set the flag",
      ]);
    },
  );
});
