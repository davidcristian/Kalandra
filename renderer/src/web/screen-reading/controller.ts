/** Reads the buttons of the connected controllers through the browser's Gamepad API, which works without the focus. */

/** How often the buttons are read. A quick press of a button lasts about 50 ms. */
export const POLL_MS = 16;

/** Returns the numbers of the buttons that are down, for each connected controller. */
export function heldButtons(): number[][] {
  return navigator
    .getGamepads()
    .filter((pad) => pad !== null)
    .map((pad) =>
      pad.buttons.flatMap((button, at) => (button.pressed ? [at] : [])),
    );
}

/**
 * Returns a function that takes the buttons that are down and returns true when all of `buttons` came down on one
 * controller. Buttons held down are one press, and so are ones held since before the first call.
 */
export function pressDetector(
  buttons: readonly number[],
): (pads: number[][]) => boolean {
  let wasDown = true;
  return (pads) => {
    const isDown =
      buttons.length > 0 &&
      pads.some((held) => buttons.every((button) => held.includes(button)));
    const isPress = isDown && !wasDown;
    wasDown = isDown;
    return isPress;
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

/** Calls `done` with the buttons of the next press, and returns a function that stops waiting for one. */
export function recordPress(done: (buttons: number[]) => void): () => void {
  const record = pressRecorder();
  const timer = setInterval(() => {
    const buttons = record(heldButtons());
    if (!buttons) return;
    clearInterval(timer);
    done(buttons);
  }, POLL_MS);
  return () => {
    clearInterval(timer);
  };
}
