import { beforeEach, describe, expect, it, vi } from "vitest";
import { openUser32 } from "../src/windowing/user32";

const windows = vi.hoisted(() => ({ calls: [] as unknown[], result: 1 }));

// Stands in for the part of Windows: keeps each call by the name of its function, and gives `result`
vi.mock("koffi", () => ({
  default: {
    load: (file: string) => ({
      func:
        (definition: string) =>
        (...args: unknown[]) => {
          const name = /(\w+)\(/.exec(definition)?.[1];
          windows.calls.push([file, name, ...args]);
          return windows.result;
        },
    }),
  },
}));

beforeEach(() => {
  [windows.calls, windows.result] = [[], 1];
});

describe("openUser32", () => {
  it("calls the functions of Windows and says whether they did it", async () => {
    const { setCursorPos, setProp } = await openUser32();
    expect(setCursorPos(3, 4)).toBe(true);
    expect(setProp(5n, "flag", 1)).toBe(true);
    expect(windows.calls).toEqual([
      ["user32.dll", "SetCursorPos", 3, 4],
      ["user32.dll", "SetPropW", 5n, "flag", 1],
    ]);

    windows.result = 0;
    expect(setCursorPos(3, 4)).toBe(false);
    expect(setProp(5n, "flag", 1)).toBe(false);
  });
});
