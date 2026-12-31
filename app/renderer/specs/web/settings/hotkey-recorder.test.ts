import { beforeEach, describe, expect, it } from "vitest";
import { createHotkeyRecorder } from "@/web/settings/hotkey-recorder";

const MOD_KEYS = ["Control", "Shift", "Alt"];

let hotkeys: string[];
let recorder: ReturnType<typeof createHotkeyRecorder>;
let held: Set<string>;

beforeEach(() => {
  hotkeys = [];
  recorder = createHotkeyRecorder((hotkey) => hotkeys.push(hotkey));
  held = new Set();
});

/** Returns the event of a key, with the modifier keys that are down after it, as the browser sends them. */
function eventOf(code: string, repeat = false) {
  const isHeld = (name: string) =>
    [...held].some((key) => key.startsWith(name));
  const [ctrlKey, shiftKey, altKey] = MOD_KEYS.map(isHeld);
  return { code, ctrlKey, shiftKey, altKey, repeat };
}

function press(...codes: string[]) {
  for (const code of codes) {
    held.add(code);
    recorder.keydown(eventOf(code));
  }
}

function release(...codes: string[]) {
  for (const code of codes) {
    held.delete(code);
    recorder.keyup(eventOf(code));
  }
}

describe("a pressed hotkey", () => {
  it.each([
    ["the key", ["Space", "ShiftLeft"]],
    ["the modifier key", ["ShiftLeft", "Space"]],
  ])("is the same when %s comes up first", (_, order) => {
    press("ShiftLeft", "Space");
    expect(hotkeys).toEqual([]);
    release(...order);
    expect(hotkeys).toEqual(["Shift + Space"]);
    expect(recorder.shown.value).toBeNull();
  });

  it.each([
    [["KeyD"], "D"],
    [["Digit5"], "5"],
    [["F6"], "F6"],
    [["ControlRight", "AltLeft", "KeyD"], "Ctrl + Alt + D"],
    [["ControlLeft", "ShiftRight", "AltLeft", "Numpad1"], "Ctrl + Shift + Alt + Numpad1"], // prettier-ignore
  ])("of %j is %s", (codes, hotkey) => {
    press(...codes);
    release(...codes.toReversed());
    expect(hotkeys).toEqual([hotkey]);
  });

  it("has the last key when the user presses another one before a release", () => {
    press("ShiftLeft", "KeyA", "KeyB");
    release("KeyA", "KeyB", "ShiftLeft");
    expect(hotkeys).toEqual(["Shift + B"]);
  });

  it("can follow another one while the modifier key stays down", () => {
    press("ShiftLeft", "KeyA");
    release("KeyA");
    press("KeyB");
    release("KeyB", "ShiftLeft");
    expect(hotkeys).toEqual(["Shift + A", "Shift + B"]);
  });
});

describe("what the field shows", () => {
  it("is the keys that are down", () => {
    const shown = () => recorder.shown.value;
    press("ShiftLeft");
    expect(shown()).toBe("Shift + …");
    press("ControlLeft");
    expect(shown()).toBe("Ctrl + Shift + …");
    release("ShiftLeft");
    expect(shown()).toBe("Ctrl + …");
    press("Space");
    expect(shown()).toBe("Ctrl + Space");
    recorder.keydown(eventOf("Space", true));
    expect(shown()).toBe("Ctrl + Space");
  });

  it("is nothing after only modifier keys, which are no hotkey", () => {
    press("ShiftLeft", "AltLeft");
    release("AltLeft", "ShiftLeft");
    expect(recorder.shown.value).toBeNull();
    expect(hotkeys).toEqual([]);
  });
});

describe("a release without a press in the field", () => {
  it("is a hotkey, since Windows sends no press of one that another program has", () => {
    held.add("ControlLeft");
    release("F6");
    expect(hotkeys).toEqual(["Ctrl + F6"]);
  });

  it.each(["Tab", "ShiftLeft", "MediaPlayPause"])("of %s is none", (code) => {
    release(code);
    expect(hotkeys).toEqual([]);
  });
});

it("forgets the keys that were down when the field lost the focus", () => {
  press("ShiftLeft", "Space");
  recorder.reset();
  expect(recorder.shown.value).toBeNull();
  release("ShiftLeft");
  expect(hotkeys).toEqual([]);
});
