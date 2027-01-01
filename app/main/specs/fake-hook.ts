import { EventEmitter } from "node:events";

// The keycodes of uiohook-napi's UiohookKey
export const Key = {
  A: 30,
  Alt: 56,
  ArrowLeft: 57419,
  ArrowRight: 57421,
  ArrowUp: 57416,
  C: 46,
  Ctrl: 29,
  D: 32,
  Delete: 3667,
  Enter: 28,
  Escape: 1,
  F: 33,
  F1: 59,
  F5: 63,
  Home: 3655,
  Q: 16,
  Shift: 42,
  Space: 57,
  V: 47,
} as const;

const KEY_NAMES = new Map<number, string>(
  Object.entries(Key).map(([name, code]) => [code, name]),
);

interface Modifiers {
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

/** Stands in for the uiohook-napi global hook: a test sends the events the hook reports, and reads the keys main pressed. */
export class FakeHook extends EventEmitter {
  /** Each key main pressed through the hook, in order, such as `Ctrl up` or `ArrowLeft tap`. */
  readonly pressed: string[] = [];

  /** Runs after each key main presses, as the game reacts to it. */
  onPress: (pressed: string) => void = () => {};

  press(keycode: number, modifiers: Modifiers = {}) {
    this.emit("keydown", { ...keyEvent(keycode), ...modifiers });
  }

  release(keycode: number, modifiers: Modifiers = {}) {
    this.emit("keyup", { ...keyEvent(keycode), ...modifiers });
  }

  wheel(x: number, y: number, rotation: number, modifiers: Modifiers = {}) {
    this.emit("wheel", { ...mouseEvent(x, y, modifiers), rotation });
  }

  move(x: number, y: number, modifiers: Modifiers = {}) {
    this.emit("mousemove", mouseEvent(x, y, modifiers));
  }

  down(x: number, y: number, button = 1) {
    this.emit("mousedown", { ...mouseEvent(x, y, {}), button });
  }

  up(x: number, y: number, button = 1) {
    this.emit("mouseup", { ...mouseEvent(x, y, {}), button });
  }

  keyToggle(keycode: number | undefined, direction: "down" | "up") {
    this.record(`${keyName(keycode)} ${direction}`);
  }

  keyTap(keycode: number | undefined) {
    this.record(`${keyName(keycode)} tap`);
  }

  private record(pressed: string) {
    this.pressed.push(pressed);
    this.onPress(pressed);
  }

  reset() {
    this.removeAllListeners();
    this.pressed.length = 0;
    this.onPress = () => {};
  }
}

function keyName(keycode: number | undefined) {
  return (keycode !== undefined && KEY_NAMES.get(keycode)) || String(keycode);
}

function keyEvent(keycode: number) {
  return { keycode, ctrlKey: false, altKey: false, shiftKey: false };
}

function mouseEvent(x: number, y: number, modifiers: Modifiers) {
  return { x, y, ctrlKey: false, altKey: false, shiftKey: false, ...modifiers };
}

export const hook = new FakeHook();
