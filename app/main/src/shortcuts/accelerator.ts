import { isModKey, KeyToElectron } from "../../../ipc/KeyToCode";

const KEY_NAMES = new Set(Object.keys(KeyToElectron));

/** Returns the Electron accelerator for a hotkey such as `Ctrl + ArrowUp`. */
export function shortcutToElectron(shortcut: string) {
  return shortcut
    .split(" + ")
    .map((k) => KeyToElectron[k as keyof typeof KeyToElectron])
    .join("+");
}

/**
 * Returns what is wrong with the keys of a hotkey, or null: only modifier keys, for which Electron 44 throws, or a key
 * name that `KeyToElectron` lacks.
 */
export function keyFailure(shortcut: string) {
  const keys = shortcut.split(" + ");
  if (keys.every(isModKey)) return "only-modifiers";
  return keys.every((key) => KEY_NAMES.has(key)) ? null : "unknown-key";
}
