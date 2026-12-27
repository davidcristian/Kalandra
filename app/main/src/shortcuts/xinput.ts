/** Reads Xbox controllers with XInput, the part of Windows that gives their buttons to a program without the focus. */

import { type PadState, STICK_MOVED } from "../../../ipc/hotkeys";

/** The numbers of the buttons in the Gamepad API's standard layout, by their bit in XInput. */
const BUTTON_BITS: ReadonlyArray<[bit: number, button: number]> = [
  [0x1000, 0],
  [0x2000, 1],
  [0x4000, 2],
  [0x8000, 3],
  [0x0100, 4],
  [0x0200, 5],
  [0x0020, 8],
  [0x0010, 9],
  [0x0040, 10],
  [0x0080, 11],
  [0x0001, 12],
  [0x0002, 13],
  [0x0004, 14],
  [0x0008, 15],
];
const LEFT_TRIGGER = 6;
const RIGHT_TRIGGER = 7;
/** How far a trigger of 0 to 255 is pressed when it counts as down, the same as in Chromium. */
const TRIGGER_DOWN = 30;

/** The size of XINPUT_STATE: a counter of 4 bytes, the buttons, both triggers and the four axes. */
export const STATE_BYTES = 16;
const STICKS_AT = [8, 10, 12, 14];

/** Returns what the bytes of an XINPUT_STATE say. */
export function padState(state: Buffer): PadState {
  const bits = state.readUInt16LE(4);
  const buttons = BUTTON_BITS.flatMap(([bit, button]) =>
    bits & bit ? [button] : [],
  );
  if (state.readUInt8(6) > TRIGGER_DOWN) buttons.push(LEFT_TRIGGER);
  if (state.readUInt8(7) > TRIGGER_DOWN) buttons.push(RIGHT_TRIGGER);
  return {
    buttons: buttons.sort((a, b) => a - b),
    isStickMoved: STICKS_AT.some(
      (at) => Math.abs(state.readInt16LE(at)) / 32768 > STICK_MOVED,
    ),
  };
}

/** Returns the state of the controller in a place from 0 to 3, or null when none is connected there. */
export type ReadPad = (place: number) => PadState | null;

/** Loads XInput, on Windows only. It rejects when Windows or koffi cannot load it. */
export async function openXInput(): Promise<ReadPad> {
  const { default: koffi } = await import("koffi");
  const getState = koffi
    .load("xinput1_4.dll")
    .func("uint32_t __stdcall XInputGetState(uint32_t, _Out_ uint8_t *)");
  const state = Buffer.alloc(STATE_BYTES);
  return (place) => (getState(place, state) === 0 ? padState(state) : null);
}
