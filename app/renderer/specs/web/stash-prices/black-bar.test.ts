import { describe, expect, it } from "vitest";
import { wideWindowBar } from "@/web/stash-prices/black-bar";

describe("wideWindowBar", () => {
  it.each([
    [5120, 1440, 832],
    [3840, 1080, 624],
    [3840, 1600, 0],
    [3440, 1440, 0],
    [2560, 1440, 0],
  ])("of a %d x %d window is %d wide", (width, height, bar) => {
    expect(wideWindowBar({ width, height })).toBeCloseTo(bar);
  });
});
