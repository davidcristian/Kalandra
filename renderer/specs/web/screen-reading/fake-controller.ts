import { vi } from "vitest";

/** Connects controllers beside an empty place, and returns a function that sets which buttons are down on each. */
export function connectControllers(count: number) {
  let held: number[][] = Array.from({ length: count }, () => []);
  const pads = () => [
    null,
    ...held.map((down) => ({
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
