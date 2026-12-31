import type { ShortcutAction } from "../../../ipc/types";
import type { UnregisteredHotkey } from "../../../ipc/hotkeys";
import type { Logger } from "../RemoteLogger";
import { keyFailure } from "./accelerator";

const KEY_FAILURES = {
  "unknown-key": "has an unknown key name",
  "only-modifiers": "has only modifier keys",
};

export interface RegistrableActions {
  actions: ShortcutAction[];
  /** The hotkeys left out for their keys. A hotkey that two actions share is not listed. */
  unregistered: UnregisteredHotkey[];
}

/**
 * Returns the actions main registers. Leaves out, with a log line, a hotkey with an unknown key name or only modifier
 * keys, a hotkey the game uses and a hotkey that two actions share, except for the `toggle-overlay` action.
 */
export function registrableActions(
  actions: ShortcutAction[],
  logger: Logger,
): RegistrableActions {
  const unregistered: UnregisteredHotkey[] = [];
  actions = actions.filter(({ shortcut }) => {
    const reason = keyFailure(shortcut);
    if (reason === null) return true;
    logger.write(
      `error [Shortcuts] Hotkey "${shortcut}" ${KEY_FAILURES[reason]} and will not be registered.`,
    );
    unregistered.push({ shortcut, reason });
    return false;
  });
  const allShortcuts = new Set([
    "Ctrl + C",
    "Ctrl + V",
    "Ctrl + A",
    "Ctrl + F",
    "Ctrl + Enter",
    "Home",
    "Delete",
    "Enter",
    "ArrowUp",
    "ArrowRight",
    "ArrowLeft",
  ]);

  for (const action of actions) {
    if (allShortcuts.has(action.shortcut)) {
      logger.write(
        `error [Shortcuts] Hotkey "${action.shortcut}" reserved by the game will not be registered.`,
      );
      unregistered.push({ shortcut: action.shortcut, reason: "game-key" });
    }
  }
  actions = actions.filter((action) => !allShortcuts.has(action.shortcut));

  const duplicates = new Set<string>();
  for (const action of actions) {
    if (allShortcuts.has(action.shortcut)) {
      logger.write(
        `error [Shortcuts] It is not possible to use the same hotkey "${action.shortcut}" for multiple actions.`,
      );
      duplicates.add(action.shortcut);
    } else {
      allShortcuts.add(action.shortcut);
    }
  }
  return {
    actions: actions.filter(
      (action) =>
        !duplicates.has(action.shortcut) ||
        action.action.type === "toggle-overlay",
    ),
    unregistered,
  };
}
