import { describe, expect, it } from "vitest";
import { anchorAfterDrag } from "@/web/overlay/drag-widget";

const VIEW = { width: 2000, height: 1000 };
const BAR = { x: 100, y: 50, width: 400, height: 100 };

describe("anchorAfterDrag", () => {
  it.each([
    ["top left", { x: 20, y: 10 }, { pos: "tl", x: 6, y: 6 }],
    ["top right", { x: 1100, y: 0 }, { pos: "tr", x: 80, y: 5 }],
    ["bottom left", { x: 0, y: 700 }, { pos: "bl", x: 5, y: 85 }],
    ["bottom right", { x: 1100, y: 700 }, { pos: "br", x: 80, y: 85 }],
  ])("holds a widget in the %s by that corner", (_, moved, anchor) => {
    expect(anchorAfterDrag(BAR, moved, VIEW)).toEqual(anchor);
  });

  it("keeps the whole widget on the screen", () => {
    expect(anchorAfterDrag(BAR, { x: 9000, y: 9000 }, VIEW)).toEqual({
      pos: "br",
      x: 100,
      y: 100,
    });
    expect(anchorAfterDrag(BAR, { x: -9000, y: -9000 }, VIEW)).toEqual({
      pos: "tl",
      x: 0,
      y: 0,
    });
  });
});
