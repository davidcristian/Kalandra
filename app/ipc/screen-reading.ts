/** The `trigger-event` target of the hotkey that reads the game window once. */
export const READ_SCREEN_TARGET = "read-screen";

/** The `trigger-event` target of the hotkey that reads the pair of the open Currency Exchange once. */
export const READ_EXCHANGE_TARGET = "read-exchange";

/** The id of the button that reads the game window once, as the hotkey does. */
export const OPEN_BUTTON = "open-prices";

/** The id of the button that turns the pricing mode on, which reads the window for the items of the open tab. */
export const MODE_BUTTON = "pricing-mode";

/** A part of the screen, in CSS pixels of the overlay page. */
export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A button of the overlay. A click names its id, since the list can change before the click arrives. */
export interface ReadingButton extends ScreenRect {
  id: string;
}

/** What the overlay draws from the last reading of the game window. */
export interface ShownReading {
  /** The buttons that main takes the clicks of while the game is active. */
  buttons: ReadingButton[];
  /** Whether each click that is not on a button closes the reading. */
  closeOnClick: boolean;
  /** Whether each turn of the mouse wheel closes the reading, only one with Ctrl, which changes the stash tab, or none. */
  closeOnWheel: "any" | "ctrl" | "never";
}

/** Tells main what the overlay draws, so main follows the input that closes it; null when it draws nothing. */
interface IpcReadingShown {
  name: "OVERLAY->MAIN::reading-shown";
  payload: ShownReading | null;
}

/** The mouse or the Escape key closes what was read. */
interface IpcCloseReading {
  name: "MAIN->OVERLAY::close-reading";
  payload: undefined;
}

/** A click on one of the buttons, and whether it allows one capture of the game window. */
interface IpcReadingButton {
  name: "MAIN->OVERLAY::reading-button";
  payload: { id: string; canRead: boolean };
}

/** Gives the overlay the focus, so the clicks of the pricing mode, or the buttons of a controller, do not reach the game. */
interface IpcFocusOverlay {
  name: "OVERLAY->MAIN::focus-overlay";
  payload: undefined;
}

/**
 * Asks main to copy the item under the mouse in the game, for a click of the user on it in the overlay. For a press of a
 * controller, main first puts the mouse at `at`, in CSS pixels of the screen.
 */
interface IpcCopyItem {
  name: "OVERLAY->MAIN::copy-item";
  payload: { id: string; at: { x: number; y: number } | null };
}

/** The area that the cursor was in during a copy, in CSS pixels of the screen. */
export interface CursorArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The text that the game copied for a `copy-item`, or null, and where the cursor was. */
interface IpcItemCopied {
  name: "MAIN->OVERLAY::item-copied";
  payload: { id: string; text: string | null; area: CursorArea };
}

/** The line of `Client.txt` that names the area the player was in when main opened the log. */
interface IpcLastArea {
  name: "MAIN->CLIENT::last-area";
  payload: { line: string };
}

/** Why main gets no area from the log: it finds none or more than one, or the game no longer writes to the one it follows. */
export type LogProblem = "not-found" | "outdated";

/** What is wrong with the game's `Client.txt`, or null, also while the user does not let main read it. */
interface IpcLogProblem {
  name: "MAIN->CLIENT::log-problem";
  payload: { problem: LogProblem | null };
}

/** Kalandra runs as administrator, with which Windows can fail to give it a picture of the game window. */
interface IpcRunsAsAdministrator {
  name: "MAIN->OVERLAY::runs-as-administrator";
  payload: undefined;
}

export type IpcScreenReading =
  | IpcRunsAsAdministrator
  | IpcLogProblem
  | IpcLastArea
  | IpcReadingShown
  | IpcCloseReading
  | IpcReadingButton
  | IpcFocusOverlay
  | IpcCopyItem
  | IpcItemCopied;
