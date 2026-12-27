/**
 * Reads the buttons of the connected controllers through the browser's Gamepad API. On Windows it gives those of Xbox
 * controllers only while the page has the focus, so main sends them too.
 */

import { type PadState, STICK_MOVED } from "@ipc/hotkeys";

/** How often the buttons are read. A quick press of a button lasts about 50 ms. */
export const POLL_MS = 16;

let padsOfMain: PadState[] = [];

/** Keeps the state of the Xbox controllers that main read last. */
export function setPadsOfMain(pads: PadState[]): void {
  padsOfMain = pads;
}

/** Returns the controllers that the browser reads. */
export function connectedPads(): Gamepad[] {
  return navigator.getGamepads().filter((pad) => pad !== null);
}

/** Returns the numbers of the buttons that are down, for each controller. One that main reads too is in it twice. */
export function heldButtons(): number[][] {
  return [
    ...connectedPads().map((pad) =>
      pad.buttons.flatMap((button, at) => (button.pressed ? [at] : [])),
    ),
    ...padsOfMain.map(({ buttons }) => buttons),
  ];
}

/** Returns whether a stick of a controller is moved. */
export function isStickMoved(): boolean {
  return (
    padsOfMain.some((pad) => pad.isStickMoved) ||
    connectedPads().some((pad) =>
      pad.axes.some((axis) => Math.abs(axis) > STICK_MOVED),
    )
  );
}

const contains = (all: readonly number[], some: readonly number[]) =>
  some.every((button) => all.includes(button));

interface Binding {
  buttons: number[];
  /** The bindings with all of these buttons and more. */
  longer: number[][];
  isDown: boolean;
  /** Whether it waits for its release, since a longer binding can still come down. */
  isWaiting: boolean;
}

/**
 * Returns a function that takes the buttons that are down and returns each binding that was pressed: all of its buttons
 * came down on one controller. Buttons held down are one press, and ones held since before the first call are none.
 * A binding whose buttons are part of a longer one counts at its release, and not when the longer one was pressed.
 */
export function pressDetector(
  bindings: readonly number[][],
): (pads: number[][]) => number[][] {
  const states = bindings
    .filter((buttons) => buttons.length > 0)
    .map(
      (buttons): Binding => ({
        buttons,
        longer: bindings.filter(
          (other) => other.length > buttons.length && contains(other, buttons),
        ),
        isDown: true,
        isWaiting: false,
      }),
    )
    .sort((a, b) => b.buttons.length - a.buttons.length);
  return (pads) => {
    const isHeld = (buttons: number[]) =>
      pads.some((held) => contains(held, buttons));
    const pressed: number[][] = [];
    for (const state of states) {
      const wasDown = state.isDown;
      state.isDown = isHeld(state.buttons);
      if (state.longer.some(isHeld)) {
        state.isWaiting = false;
      } else if (state.isDown && !wasDown) {
        if (state.longer.length === 0) pressed.push(state.buttons);
        else state.isWaiting = true;
      } else if (!state.isDown && state.isWaiting) {
        state.isWaiting = false;
        pressed.push(state.buttons);
      }
    }
    return pressed;
  };
}

/** Returns a function that takes the buttons that are down, and returns those of one press once all of them are up. */
function pressRecorder(): (pads: number[][]) => number[] | null {
  let recorded: number[] = [];
  return (pads) => {
    // Steam can show one controller as two, so the one with the most buttons down counts
    const held = pads.reduce(
      (most, pad) => (pad.length > most.length ? pad : most),
      [],
    );
    if (held.length === 0 && recorded.length > 0) return recorded;
    if (held.length > recorded.length) recorded = held;
    return null;
  };
}

let cancelRecording: (() => void) | null = null;

/** Returns whether a field of the settings waits for buttons, which then start no action. */
export function isRecording(): boolean {
  return cancelRecording !== null;
}

/**
 * Calls `done` with the buttons of the next press, or with null when it is stopped: by the function it returns or by the
 * next recording, since only one field can wait for buttons.
 */
export function recordPress(
  done: (buttons: number[] | null) => void,
): () => void {
  cancelRecording?.();
  const record = pressRecorder();
  const finish = (buttons: number[] | null) => {
    if (cancelRecording !== cancel) return;
    cancelRecording = null;
    clearInterval(timer);
    done(buttons);
  };
  const cancel = () => {
    finish(null);
  };
  const timer = setInterval(() => {
    const buttons = record(heldButtons());
    if (buttons) finish(buttons);
  }, POLL_MS);
  cancelRecording = cancel;
  return cancel;
}
