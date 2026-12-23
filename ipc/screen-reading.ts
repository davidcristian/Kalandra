/** The `trigger-event` target of the hotkey that reads the game window once. */
export const READ_SCREEN_TARGET = "read-screen";

/** The `trigger-event` target of the hotkey that searches each reward without a price on the trade site. */
export const SEARCH_REWARDS_TARGET = "search-rewards";

/** A part of the screen, in CSS pixels of the overlay page. */
export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What the overlay draws from the last reading of the game window, or for the note that names the hotkey. */
export interface ShownReading {
  /** The buttons that main takes the clicks of while the game is active. */
  buttons: ScreenRect[];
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

/** The mouse closes what was read, and the Escape key also the note that names the hotkey. */
interface IpcCloseReading {
  name: "MAIN->OVERLAY::close-reading";
  payload: { by: "escape" | "mouse" };
}

/** A click on one of the buttons, by its place in the list. */
interface IpcReadingButton {
  name: "MAIN->OVERLAY::reading-button";
  payload: { button: number };
}

/** The controller buttons that read the game window were pressed. The page sees them, since no hotkey can have them. */
interface IpcControllerPress {
  name: "OVERLAY->MAIN::controller-press";
  payload: undefined;
}

/** The line of `Client.txt` that names the area the player was in when main opened the log. */
interface IpcLastArea {
  name: "MAIN->CLIENT::last-area";
  payload: { line: string };
}

export type IpcScreenReading =
  | IpcLastArea
  | IpcReadingShown
  | IpcControllerPress
  | IpcCloseReading
  | IpcReadingButton;
