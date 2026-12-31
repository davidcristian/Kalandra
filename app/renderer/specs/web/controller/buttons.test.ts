import { afterEach, describe, expect, it, vi } from "vitest";
import { screenReadingDefault } from "@/web/screen-reading/settings";
import { flipKeyText, readKeyText } from "@/web/controller/binding-text";
import {
  heldButtons,
  isRecording,
  isStickMoved,
  pressDetector,
  recordPress,
  setPadsOfMain,
} from "@/web/controller/buttons";
import { connectControllers, moveStick } from "./fake-controller";

afterEach(() => {
  setPadsOfMain([]);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Returns the bindings pressed at each reading of one controller. */
function presses(bindings: number[][], readings: number[][]) {
  const detect = pressDetector(bindings);
  return readings.map((held) => detect([held]));
}

describe("heldButtons", () => {
  it("gives the buttons of each controller, and leaves out the empty places", () => {
    const hold = connectControllers(2);
    hold([10, 11], [3]);

    expect(heldButtons()).toEqual([[10, 11], [3]]);
  });

  it("adds the controllers that main reads, until it sends others", () => {
    const hold = connectControllers(1);
    hold([0]);
    setPadsOfMain([{ buttons: [10, 11], isStickMoved: false }]);
    expect(heldButtons()).toEqual([[0], [10, 11]]);

    setPadsOfMain([]);
    expect(heldButtons()).toEqual([[0]]);
  });
});

describe("isStickMoved", () => {
  it("leaves out a stick that rests a little off its middle", () => {
    connectControllers(1);
    moveStick(0.2);
    expect(isStickMoved()).toBe(false);
    moveStick(-0.9);
    expect(isStickMoved()).toBe(true);
    moveStick(0);
    expect(isStickMoved()).toBe(false);
    setPadsOfMain([{ buttons: [], isStickMoved: true }]);
    expect(isStickMoved()).toBe(true);
  });
});

describe("pressDetector", () => {
  it("gives one press for a button held down, and another after it was up", () => {
    expect(presses([[10]], [[], [10], [10], [], [10]])).toEqual([
      [],
      [[10]],
      [],
      [],
      [[10]],
    ]);
  });

  it("gives a press when the last button of a combination comes down", () => {
    expect(
      presses([[10, 11]], [[], [10], [10, 11, 0], [11], [10, 11]]),
    ).toEqual([[], [], [[10, 11]], [], [[10, 11]]]);
  });

  it("does not combine the buttons of two controllers", () => {
    const detect = pressDetector([[10, 11]]);
    expect(detect([[], []])).toEqual([]);
    expect(detect([[10], [11]])).toEqual([]);
  });

  it("gives no press for a button that was down before, or for a binding without buttons", () => {
    expect(presses([[10]], [[10], [10]])).toEqual([[], []]);
    expect(presses([[]], [[], [1], []])).toEqual([[], [], []]);
  });

  it("gives a button at its release when a longer binding has it too", () => {
    expect(presses([[10], [10, 11]], [[], [10], [10], []])).toEqual([
      [],
      [],
      [],
      [[10]],
    ]);
  });

  it("gives only the longer binding when all of its buttons come down, in any order", () => {
    for (const first of [10, 11]) {
      expect(
        presses([[10], [11], [10, 11]], [[], [first], [10, 11], [first], []]),
      ).toEqual([[], [], [[10, 11]], [], []]);
    }
  });
});

describe("recordPress", () => {
  it("gives the most buttons that were down together once, when all are up", () => {
    vi.useFakeTimers();
    const hold = connectControllers(2);
    const pressed: Array<number[] | null> = [];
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
    const pressed: Array<number[] | null> = [];
    const stop = recordPress((buttons) => pressed.push(buttons));
    hold([10]);
    vi.advanceTimersByTime(100);
    stop();
    hold([]);
    vi.advanceTimersByTime(100);

    expect(pressed).toEqual([null]);
    expect(vi.getTimerCount()).toBe(0);
    expect(isRecording()).toBe(false);
  });

  it("stops the field that waited before, so one press sets one field", () => {
    vi.useFakeTimers();
    const hold = connectControllers(1);
    const first: Array<number[] | null> = [];
    const second: Array<number[] | null> = [];
    recordPress((buttons) => first.push(buttons));
    recordPress((buttons) => second.push(buttons));
    expect(isRecording()).toBe(true);
    hold([10]);
    vi.advanceTimersByTime(100);
    hold([]);
    vi.advanceTimersByTime(100);

    expect([first, second]).toEqual([[null], [[10]]]);
    expect(isRecording()).toBe(false);
  });
});

describe("readKeyText", () => {
  const t = (key: string, named?: Record<string, unknown>) =>
    `${key.replace("controller.", "")}${named ? JSON.stringify(named) : ""}`;

  it.each([
    ["F6", undefined, "F6"],
    [null, undefined, ""],
    [null, [10, 17], "button_10 + button_17"],
    [null, [18], 'button_other{"number":18}'],
    ["F6", [10], 'key_or_buttons{"key":"F6","buttons":"button_10"}'],
  ])("names the key %s and the buttons %o", (key, buttons, text) => {
    const config = {
      screenReading: { ...screenReadingDefault(), key },
      controller: { enabled: true, bindings: { "read-screen": buttons } },
    };
    expect(readKeyText(config, t)).toBe(text);

    config.controller.enabled = false;
    expect(readKeyText(config, t)).toBe(key ?? "");
  });

  it("does not name what checks a currency flip, which has a text of its own", () => {
    const config = {
      screenReading: { ...screenReadingDefault(), key: "F6", flipKey: "F8" },
      controller: { enabled: true, bindings: { "read-exchange": [10] } },
    };
    expect(readKeyText(config, t)).toBe("F6");
    expect(flipKeyText(config, t)).toBe(
      'key_or_buttons{"key":"F8","buttons":"button_10"}',
    );
  });
});
