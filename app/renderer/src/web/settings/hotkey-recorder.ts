/** Reads the hotkey that the user presses in a field. */

import { readonly, shallowRef } from "vue";
import { hotkeyToString, KeyToCode } from "@ipc/KeyToCode";

export type KeyEvent = Pick<
  KeyboardEvent,
  "code" | "ctrlKey" | "shiftKey" | "altKey" | "repeat"
>;

/** Returns the name that a hotkey has for a key, or null for Ctrl, Shift, Alt and a key that no hotkey can have. */
function keyName(code: string): string | null {
  const name = code.replace(/^(?:Key|Digit)/, "");
  return Object.hasOwn(KeyToCode, name) ? name : null;
}

const withModKeys = (keys: string[], event: KeyEvent) =>
  hotkeyToString(keys, event.ctrlKey, event.shiftKey, event.altKey);

/**
 * Takes the key events of a field, and calls `onHotkey` when the first key of a pressed hotkey comes up. `shown` is what
 * the user holds down until then.
 */
export function createHotkeyRecorder(onHotkey: (hotkey: string) => void) {
  const shown = shallowRef<string | null>(null);
  const down = new Set<string>();
  let hotkey: string | null = null;

  function showModKeys(event: KeyEvent) {
    const modKeys = withModKeys([], event);
    shown.value = modKeys ? `${modKeys} + …` : null;
  }

  return {
    shown: readonly(shown),
    keydown(event: KeyEvent) {
      if (event.repeat) return;
      down.add(event.code);
      const name = keyName(event.code);
      if (name !== null) {
        hotkey = withModKeys([name], event);
        shown.value = hotkey;
      } else if (hotkey === null) {
        showModKeys(event);
      }
    },
    keyup(event: KeyEvent) {
      const wasDown = down.delete(event.code);
      const name = keyName(event.code);
      if (hotkey !== null) {
        const pressed = hotkey;
        hotkey = null;
        shown.value = null;
        onHotkey(pressed);
      } else if (wasDown || name === null) {
        if (shown.value !== null) showModKeys(event);
      } else if (name !== "Tab") {
        // Windows sends only the release of a key that is the hotkey of another program. A lone release of Tab is from
        // the press that moved the focus into the field
        onHotkey(withModKeys([name], event));
      }
    },
    /** Forgets the keys that are down when the field loses the focus, whose releases go elsewhere. */
    reset() {
      down.clear();
      hotkey = null;
      shown.value = null;
    },
  };
}
