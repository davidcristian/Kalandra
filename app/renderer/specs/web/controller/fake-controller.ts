import { vi } from "vitest";

let axes = [0, 0, 0, 0];

/** Moves a stick of the connected controllers along one of its axes, from -1 to 1. */
export function moveStick(value: number, axis = 0) {
  axes[axis] = value;
}

/** Connects controllers beside an empty place, and returns a function that sets which buttons are down on each. */
export function connectControllers(count: number) {
  axes = [0, 0, 0, 0];
  let held: number[][] = Array.from({ length: count }, () => []);
  const pads = () => [
    null,
    ...held.map((down) => ({
      axes,
      buttons: Array.from({ length: 18 }, (_, at) => ({
        pressed: down.includes(at),
      })),
    })),
  ];
  vi.stubGlobal("navigator", {
    userAgent: navigator.userAgent,
    getGamepads: pads,
  });
  return (...down: number[][]) => {
    held = down;
  };
}
