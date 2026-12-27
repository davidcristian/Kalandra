import { describe, expect, it, vi } from "vitest";
import { openXInput, padState, STATE_BYTES } from "../src/shortcuts/xinput";

/** The result of XInputGetState for a place without a controller. */
const NOT_CONNECTED = 1167;

// Stands in for the part of Windows with a controller in the second place, whose A button is down
vi.mock("koffi", () => ({
  default: {
    load: (file: string) => {
      if (file !== "xinput1_4.dll") throw new Error(`no ${file}`);
      return {
        func: () => (place: number, bytes: Buffer) => {
          if (place !== 1) return NOT_CONNECTED;
          bytes.writeUInt16LE(0x1000, 4);
          return 0;
        },
      };
    },
  },
}));

/** Returns an XINPUT_STATE with these buttons, triggers and left, then right stick. */
function state(bits: number, triggers = [0, 0], sticks = [0, 0, 0, 0]) {
  const bytes = Buffer.alloc(STATE_BYTES);
  bytes.writeUInt32LE(0xffffffff, 0);
  bytes.writeUInt16LE(bits, 4);
  triggers.forEach((value, i) => bytes.writeUInt8(value, 6 + i));
  sticks.forEach((value, i) => bytes.writeInt16LE(value, 8 + 2 * i));
  return bytes;
}

describe("padState", () => {
  it.each([
    ["A, B, X, Y", 0xf000, [0, 1, 2, 3]],
    ["LB, RB", 0x0300, [4, 5]],
    ["View", 0x0020, [8]],
    ["Menu", 0x0010, [9]],
    ["both sticks", 0x00c0, [10, 11]],
    ["D-pad up", 0x0001, [12]],
    ["D-pad down", 0x0002, [13]],
    ["D-pad left", 0x0004, [14]],
    ["D-pad right", 0x0008, [15]],
    ["nothing", 0, []],
  ])("gives %s its numbers in the Gamepad API", (_name, bits, buttons) => {
    expect(padState(state(bits)).buttons).toEqual(buttons);
  });

  it("counts a trigger as a button once it is pressed a little", () => {
    expect(padState(state(0x0040, [30, 31])).buttons).toEqual([7, 10]);
    expect(padState(state(0, [255, 0])).buttons).toEqual([6]);
  });

  it("tells a moved stick from one that rests off its middle", () => {
    const isMoved = (...sticks: number[]) =>
      padState(state(0, [0, 0], sticks)).isStickMoved;
    expect(isMoved(8000, -8000, 8000, -8000)).toBe(false);
    expect(isMoved(-32768, 0, 0, 0)).toBe(true);
    expect(isMoved(0, 0, 0, 30000)).toBe(true);
  });
});

describe("openXInput", () => {
  it("reads the state of a connected controller, and null for an empty place", async () => {
    const readPad = await openXInput();

    expect(readPad(1)).toEqual({ buttons: [0], isStickMoved: false });
    expect(readPad(0)).toBeNull();
  });
});
