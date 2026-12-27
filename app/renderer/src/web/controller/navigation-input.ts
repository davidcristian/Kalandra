/** Turns the state of a controller into the steps, presses and scrolling of a player who uses the overlay with it. */

import { STICK_MOVED } from "@ipc/hotkeys";
import type { Direction } from "./nearest";

/** The buttons that the overlay uses, by their numbers in the Gamepad API's standard layout. */
export const BUTTON = { click: 0, back: 1, clear: 2 } as const;

const DIRECTIONS: readonly [
  direction: Direction,
  button: number,
  axis: number,
  sign: number,
][] = [
  ["up", 12, 1, -1],
  ["down", 13, 1, 1],
  ["left", 14, 0, -1],
  ["right", 15, 0, 1],
];
/** The vertical axis of the right stick. */
const SCROLL_AXIS = 3;
/** A worn stick rests a little off the middle, so a move below this scrolls nothing. */
const SCROLL_FROM = 0.2;

/** In readings of 16 ms: a held direction steps again after 400 ms, and then every 96 ms. */
const FIRST_REPEAT = 25;
const NEXT_REPEAT = 6;

export interface NavigationInput {
  /** The direction to step to, once for a press and again while it is held. */
  step: Direction | null;
  pressed: number[];
  released: number[];
  /** How far the right stick is down, from -1 to 1. */
  scroll: number;
}

type Pad = Pick<Gamepad, "buttons" | "axes">;

/**
 * Returns a function that reads the controllers. What is already held at the first reading counts only after a release,
 * so the press that opened the overlay does nothing in it.
 */
export function navigationReader(): (pads: readonly Pad[]) => NavigationInput {
  let held: Set<number> | null = null;
  let direction: Direction | null = null;
  let readings = 0;

  return (pads) => {
    const now = new Set<number>(
      Object.values(BUTTON).filter((button) =>
        pads.some((pad) => pad.buttons[button]?.pressed),
      ),
    );
    const towards =
      DIRECTIONS.find(([, button, axis, sign]) =>
        pads.some(
          (pad) =>
            pad.buttons[button]?.pressed ||
            (pad.axes[axis] ?? 0) * sign > STICK_MOVED,
        ),
      )?.[0] ?? null;

    const isFirst = held === null;
    const before: Set<number> = held ?? now;
    held = now;
    if (towards !== direction) {
      direction = towards;
      // A direction held since before the first reading never reaches a repeat
      readings = isFirst ? -Infinity : 0;
    } else {
      readings += 1;
    }
    const isStep =
      readings === 0 ||
      (readings >= FIRST_REPEAT &&
        (readings - FIRST_REPEAT) % NEXT_REPEAT === 0);
    const scroll = pads
      .map((pad) => pad.axes[SCROLL_AXIS] ?? 0)
      .find((axis) => Math.abs(axis) > SCROLL_FROM);

    return {
      step: isStep ? direction : null,
      pressed: [...now].filter((button) => !before.has(button)),
      released: [...before].filter((button) => !now.has(button)),
      scroll: scroll ?? 0,
    };
  };
}
