import type { ShortcutAction } from "./types";

/**
 * Why main did not register a hotkey: a key name it has no accelerator for, only modifier keys, a key the game uses,
 * a key that another program holds or Electron throws for, or an unapproved Wayland shortcut.
 */
export type HotkeyFailure =
  | "unknown-key"
  | "only-modifiers"
  | "game-key"
  | "taken"
  | "desktop-unapproved";

export interface UnregisteredHotkey {
  shortcut: string;
  reason: HotkeyFailure;
}

/** The hotkeys of the config that main did not register, sent after each `update-host-config` and each change. */
interface IpcUnregisteredHotkeys {
  name: "MAIN->CLIENT::unregistered-hotkeys";
  payload: { hotkeys: UnregisteredHotkey[] };
}

/** An action that controller buttons start when all of them are down, by their numbers in the Gamepad API. */
export interface ControllerAction {
  buttons: number[];
  action: ShortcutAction["action"];
}

/** The buttons of a controller action were pressed. The page sees them, since the system has no hotkeys for them. */
interface IpcControllerPress {
  name: "OVERLAY->MAIN::controller-press";
  payload: { buttons: number[] };
}

/** How far a stick is from its middle when the player moves it. A worn stick rests a little off the middle. */
export const STICK_MOVED = 0.6;

/** A controller that main reads: the buttons that are down, by their numbers in the Gamepad API, and its sticks. */
export interface PadState {
  buttons: number[];
  isStickMoved: boolean;
}

/** The connected Xbox controllers, sent at each change. The page cannot read these while the game has the focus. */
interface IpcControllerState {
  name: "MAIN->OVERLAY::controller-state";
  payload: { pads: PadState[] };
}

/** Tells a page about the active Wayland portal setup: missing tools, keyboard permission and KDE bindings. */
interface IpcDesktopShortcutsConfig {
  name: "MAIN->CLIENT::desktop-shortcuts-config";
  payload: {
    available: boolean;
    missingClipboardTool?: boolean;
    keyboardPermissionNeeded?: boolean;
    remindKeyboardPermission?: boolean;
    configureShortcutsUnsupported?: boolean;
    bindings?: Record<string, string>;
  };
}

/** Asks main to open the desktop environment's global shortcut prompt/settings or keyboard permission prompt. */
interface IpcConfigureDesktopShortcuts {
  name: "CLIENT->MAIN::configure-desktop-shortcuts";
  payload: { shortcuts?: ShortcutAction[]; target?: "shortcuts" | "keyboard" };
}

export type IpcHotkeys =
  | IpcUnregisteredHotkeys
  | IpcControllerPress
  | IpcControllerState
  | IpcDesktopShortcutsConfig
  | IpcConfigureDesktopShortcuts;
