import { afterEach, describe, expect, it, vi } from "vitest";
import {
  heldButtons,
  pressDetector,
  recordPress,
} from "@/web/screen-reading/controller";
import { readKeyText } from "@/web/screen-reading/key-names";
import { connectControllers } from "./fake-controller";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Returns which of the readings is a press of the buttons. */
function presses(buttons: number[], readings: number[][][]) {
  const isPress = pressDetector(buttons);
  return readings.map((pads) => isPress(pads));
}

describe("heldButtons", () => {
  it("gives the buttons of each controller, and leaves out the empty places", () => {
    const hold = connectControllers(2);
    hold([10, 11], [3]);

    expect(heldButtons()).toEqual([[10, 11], [3]]);
  });
});

describe("pressDetector", () => {
  it("gives one press for a button held down, and another after it was up", () => {
    expect(presses([10], [[[]], [[10]], [[10]], [[]], [[10]]])).toEqual([
      false,
      true,
      false,
      false,
      true,
    ]);
  });

  it("gives a press when the last button of a combination comes down", () => {
    expect(
      presses([10, 11], [[[]], [[10]], [[10, 11, 0]], [[11]], [[10, 11]]]),
    ).toEqual([false, false, true, false, true]);
  });

  it("does not combine the buttons of two controllers", () => {
    expect(
      presses(
        [10, 11],
        [
          [[], []],
          [[10], [11]],
        ],
      ),
    ).toEqual([false, false]);
  });

  it("gives no press for a button that was down before, or without buttons", () => {
    expect(presses([10], [[[10]], [[10]]])).toEqual([false, false]);
    expect(presses([], [[[]], [[1]], [[]]])).toEqual([false, false, false]);
  });
});

describe("recordPress", () => {
  it("gives the most buttons that were down together once, when all are up", () => {
    vi.useFakeTimers();
    const hold = connectControllers(2);
    const pressed: number[][] = [];
    recordPress((buttons) => pressed.push(buttons));
    // Steam can show one controller as two
    for (const down of [[[]], [[10], []], [[10, 11], [10]], [[11], []]]) {
      hold(...down);
      vi.advanceTimersByTime(100);
    }
    expect(pressed).toEqual([]);

    hold([], []);
    vi.advanceTimersByTime(100);
    hold([4], []);
    vi.advanceTimersByTime(100);
    hold([], []);
    vi.advanceTimersByTime(100);
    expect(pressed).toEqual([[10, 11]]);
  });

  it("reads no controller after it is stopped", () => {
    vi.useFakeTimers();
    const hold = connectControllers(1);
    const pressed: number[][] = [];
    const stop = recordPress((buttons) => pressed.push(buttons));
    hold([10]);
    vi.advanceTimersByTime(100);
    stop();
    hold([]);
    vi.advanceTimersByTime(100);

    expect(pressed).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("readKeyText", () => {
  const t = (key: string, named?: Record<string, unknown>) =>
    `${key.replace("screen_reading.", "")}${named ? JSON.stringify(named) : ""}`;

  it.each([
    ["F6", [], "F6"],
    [null, [], ""],
    [null, [10, 17], "button_10 + button_17"],
    [null, [18], 'button_other{"number":18}'],
    ["F6", [10], 'key_or_controller{"key":"F6","controller":"button_10"}'],
  ])("names the key %s and the buttons %o", (key, controllerButtons, text) => {
    expect(readKeyText({ key, controllerButtons }, t)).toBe(text);
  });
});
