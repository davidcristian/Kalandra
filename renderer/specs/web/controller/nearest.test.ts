import { describe, expect, it } from "vitest";
import { type Box, type Direction, nearestIn } from "@/web/controller/nearest";

const box = (left: number, top: number, width = 20, height = 10): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

describe("nearestIn", () => {
  it.each<[Direction, string]>([
    ["up", "above"],
    ["down", "below"],
    ["left", "before"],
    ["right", "after"],
  ])("goes %s to the box that is %s", (direction, expected) => {
    const boxes = {
      above: box(100, 60),
      below: box(100, 140),
      before: box(40, 100),
      after: box(160, 100),
    };

    const at = nearestIn(direction, box(100, 100), Object.values(boxes));

    expect(Object.keys(boxes)[at]).toBe(expected);
  });

  it("stays in the row although a box of another row is closer", () => {
    const boxes = [box(125, 120), box(160, 100)];
    expect(nearestIn("right", box(100, 100), boxes)).toBe(1);
  });

  it("takes the box with the closer middle when both are as far", () => {
    const boxes = [box(0, 120, 300), box(95, 120, 30)];
    expect(nearestIn("down", box(100, 100), boxes)).toBe(1);
  });

  it("returns -1 when nothing is further on", () => {
    // The last one ends where the start does, as a button inside a wider one can
    const boxes = [box(40, 100), box(100, 60), box(110, 100, 10)];
    expect(nearestIn("right", box(100, 100), boxes)).toBe(-1);
  });
});
