import { clipboard, globalShortcut, type Point } from "electron";
import { uIOhook, UiohookKey, type UiohookMouseEvent } from "uiohook-napi";
import { isModKey } from "../../../ipc/KeyToCode";
import type { UnregisteredHotkey } from "../../../ipc/hotkeys";
import type { ShortcutAction } from "../../../ipc/types";
import type { Logger } from "../RemoteLogger";
import { registerHotkey } from "./register-hotkey";

type UiohookKeyT = keyof typeof UiohookKey;

/** Sends key taps and modifier toggles to the active window. */
export interface KeySender {
  keyTap: (
    keycode: number,
    modifiers?: number[],
    releaseDelayMs?: number,
  ) => void;
  keyToggle: (keycode: number, direction: "down" | "up") => void;
  /** True when `keyTap(code, mods, releaseDelayMs)` runs press, delay and modifier release atomically in a queue. */
  readonly atomicCopyKeys?: boolean;
  /** Opens a desktop keyboard permission prompt when supported. */
  configure?: () => Promise<void>;
}

/** Platform backends injected into `Shortcuts`; defaults use Electron and `uiohook-napi`. */
export interface ShortcutsDeps {
  registrar?: ShortcutRegistrar;
  keys?: KeySender;
  clipboard?: ClipboardBackend;
  pointer?: PointerTracker;
  getCursorPoint?: () => Point;
  enableGlobalHook?: boolean;
}

/** Default key sender backed by `uiohook-napi`. */
export const uiohookKeySender: KeySender = {
  keyTap(keycode, modifiers) {
    if (modifiers !== undefined) {
      uIOhook.keyTap(keycode, modifiers);
    } else {
      uIOhook.keyTap(keycode);
    }
  },
  keyToggle(keycode, direction) {
    uIOhook.keyToggle(keycode, direction);
  },
};

/** Registers and unregisters global hotkeys while the game window is active. */
export interface ShortcutRegistrar {
  /** Whether a triggered hotkey still has physical keys down in the game that need releasing. */
  readonly releasePressedKeys: boolean;
  /**
   * Registers `actions` in place of those from before, and returns the hotkeys that failed. A registration that a later
   * `register()` or `unregisterAll()` overtook returns undefined, so that its late result replaces no newer one.
   */
  register: (
    actions: ShortcutAction[],
    onTrigger: (entry: ShortcutAction) => void,
  ) =>
    | Promise<UnregisteredHotkey[] | undefined>
    | UnregisteredHotkey[]
    | undefined;
  unregisterAll: () => void;
  /** Opens the desktop environment's global shortcut prompt or settings when supported. */
  configure?: (
    actions: ShortcutAction[],
  ) => Promise<UnregisteredHotkey[] | void>;
  /** Reads the desktop environment's current bindings without opening a dialog. */
  syncBindings?: (actions?: ShortcutAction[]) => Promise<void>;
  /** Subscribes to asynchronous unapproved-shortcut updates from the desktop portal. */
  setFailureListener?: (
    listener: (failed: UnregisteredHotkey[]) => void,
  ) => void;
}

/** Default shortcut registrar backed by Electron's `globalShortcut`. */
export function electronShortcutRegistrar(
  logger: Pick<Logger, "write">,
): ShortcutRegistrar {
  return {
    releasePressedKeys: true,
    register(actions, onTrigger) {
      globalShortcut.unregisterAll();
      const taken: UnregisteredHotkey[] = [];
      for (const entry of actions) {
        const isOk = registerHotkey(
          entry.shortcut,
          () => {
            onTrigger(entry);
          },
          logger,
        );
        if (!isOk) {
          taken.push({ shortcut: entry.shortcut, reason: "taken" });
        }
      }
      return taken;
    },
    unregisterAll() {
      globalShortcut.unregisterAll();
    },
  };
}

/** Reads and writes plain text on the system clipboard. */
export interface ClipboardBackend {
  readText: () => Promise<string> | string;
  writeText: (text: string) => Promise<void> | void;
}

/** Default clipboard backend backed by Electron's `clipboard`. */
export const electronClipboardBackend: ClipboardBackend = {
  readText: async () => await clipboard.readText(),
  writeText: async (text) => {
    await clipboard.writeText(text);
  },
};

/** Pointer position and modifiers reported while tracking a widget area. */
export interface PointerEvent {
  x: number;
  y: number;
  ctrlKey?: boolean;
  altKey?: boolean;
}

/** Follows global pointer moves and clicks while an exclusive widget is open. */
export interface PointerTracker {
  /** True when coordinates are already in logical DIPs rather than physical screen pixels. */
  readonly usesLogicalCoords: boolean;
  /** False when the backend cannot report held modifier keys (`Ctrl`/`Alt`) on pointer moves. */
  readonly reportsModifiers?: boolean;
  start: (
    onMove: (e: PointerEvent) => void,
    onDown: (e: PointerEvent) => void,
  ) => void;
  stop: () => void;
}

/** Releases the physical keys of a triggered hotkey that would otherwise stay down in the game. */
export function releaseShortcutKeys(
  entry: Pick<ShortcutAction, "shortcut" | "keepModKeys">,
  keys: KeySender,
) {
  if (entry.keepModKeys) {
    const nonModKey = entry.shortcut
      .split(" + ")
      .filter((key) => !isModKey(key))[0];
    keys.keyToggle(UiohookKey[nonModKey as UiohookKeyT], "up");
  } else {
    entry.shortcut
      .split(" + ")
      .reverse()
      .forEach((key) => {
        keys.keyToggle(UiohookKey[key as UiohookKeyT], "up");
      });
  }
}

/** Presses the game's item copy keys (`Ctrl + C`) and releases `Ctrl` after a short wait. */
export function pressKeysToCopyItemText(
  pressedModKeys: string[],
  keys: KeySender,
) {
  // On macOS a held Ctrl is pressed again: without that, the game copied no modifier descriptions there
  const pressesCtrl =
    process.platform === "darwin" || !pressedModKeys.includes("Ctrl");
  if (pressesCtrl && keys.atomicCopyKeys) {
    keys.keyTap(UiohookKey.C, [UiohookKey.Ctrl], 10);
    return;
  }
  if (pressesCtrl) keys.keyToggle(UiohookKey.Ctrl, "down");

  keys.keyTap(UiohookKey.C);

  if (!pressesCtrl) return;
  // The game dropped a key release sent right after the copy key, so it is sent 10 ms later
  setTimeout(() => {
    keys.keyToggle(UiohookKey.Ctrl, "up");
  }, 10);
}

/** Default pointer tracker backed by `uiohook-napi`. */
export function uiohookPointerTracker(): PointerTracker {
  let moveListener: ((e: UiohookMouseEvent) => void) | undefined;
  let downListener: ((e: UiohookMouseEvent) => void) | undefined;

  return {
    usesLogicalCoords: false,
    reportsModifiers: true,
    start(onMove, onDown) {
      this.stop();
      moveListener = (e) => {
        onMove(e);
      };
      downListener = (e) => {
        onDown(e);
      };
      uIOhook.addListener("mousemove", moveListener);
      uIOhook.addListener("mousedown", downListener);
    },
    stop() {
      if (moveListener) {
        uIOhook.removeListener("mousemove", moveListener);
        moveListener = undefined;
      }
      if (downListener) {
        uIOhook.removeListener("mousedown", downListener);
        downListener = undefined;
      }
    },
  };
}
