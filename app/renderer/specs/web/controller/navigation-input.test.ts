import { beforeEach, describe, expect, it } from "vitest";
import { BUTTON, navigationReader } from "@/web/controller/navigation-input";

const pad = (buttons: number[] = [], axes = [0, 0, 0, 0]) => ({
  axes,
  buttons: Array.from({ length: 17 }, (_, at) => ({
    pressed: buttons.includes(at),
    touched: false,
    value: 0,
  })),
});

let read: ReturnType<typeof navigationReader>;

/** Reads the same state a number of times, and returns how many steps that gave. */
const steps = (readings: number, state: ReturnType<typeof pad>) =>
  Array.from({ length: readings }, () => read([state]).step).filter(Boolean)
    .length;

beforeEach(() => {
  read = navigationReader();
  read([pad()]);
});

describe("navigationReader", () => {
  it.each([
    [12, [0, -1], "up"],
    [13, [0, 1], "down"],
    [14, [-1, 0], "left"],
    [15, [1, 0], "right"],
  ])("steps with button %i or the stick at %o %s", (button, axes, step) => {
    expect(read([pad([button])]).step).toBe(step);
    read([pad()]);
    expect(read([pad(), pad([], axes)]).step).toBe(step);
  });

  it("steps again while a direction is held, after a pause", () => {
    expect(steps(25, pad([13]))).toBe(1);
    expect(steps(12, pad([13]))).toBe(2);
    expect(steps(50, pad())).toBe(0);
  });

  it("gives each press and each release once", () => {
    const down = read([pad([BUTTON.click])]);
    const held = read([pad([BUTTON.click])]);
    const up = read([pad()]);

    expect([down.pressed, down.released]).toEqual([[BUTTON.click], []]);
    expect([held.pressed, held.released]).toEqual([[], []]);
    expect([up.pressed, up.released]).toEqual([[], [BUTTON.click]]);
  });

  it("leaves out what was held before the first reading", () => {
    read = navigationReader();
    const first = read([pad([BUTTON.back, 13])]);
    expect(first.pressed).toEqual([]);
    expect(steps(100, pad([13]))).toBe(0);
    read([pad()]);
    expect(steps(1, pad([13]))).toBe(1);
  });

  it("scrolls with the right stick, and not for one that rests off its middle", () => {
    expect(read([pad([], [0, 0, 0, 0.5])]).scroll).toBe(0.5);
    expect(read([pad([], [0, 0, 0, 0.1])]).scroll).toBe(0);
  });
});
