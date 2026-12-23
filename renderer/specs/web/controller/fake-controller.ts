import { vi } from "vitest";

let axis = 0;

/** Moves the first stick of the connected controllers, from -1 to 1. */
export function moveStick(value: number) {
  axis = value;
}

/** Connects controllers beside an empty place, and returns a function that sets which buttons are down on each. */
export function connectControllers(count: number) {
  axis = 0;
  let held: number[][] = Array.from({ length: count }, () => []);
  const pads = () => [
    null,
    ...held.map((down) => ({
      axes: [axis, 0, 0, 0],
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
