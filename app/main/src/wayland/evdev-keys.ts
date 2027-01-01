import crypto from "node:crypto";
import { UiohookKey } from "uiohook-napi";
import type { ShortcutAction } from "../../../ipc/types";

/**
 * Maps only the `UiohookKey` values Kalandra sends to the game on Wayland (copy item, stash search and chat commands)
 * to Linux evdev keycodes (`input-event-codes.h`). Any other key is ignored by `RemoteDesktopKeySender`.
 */
const UIOHOOK_TO_EVDEV: ReadonlyMap<number, number> = new Map([
  [UiohookKey.Escape, 1],
  [UiohookKey.Enter, 28],
  [UiohookKey.Ctrl, 29],
  [UiohookKey.A, 30],
  [UiohookKey.F, 33],
  [UiohookKey.C, 46],
  [UiohookKey.V, 47],
  [UiohookKey.Home, 102],
  [UiohookKey.ArrowUp, 103],
  [UiohookKey.Delete, 111],
]);

/** Returns the Linux evdev keycode for a `UiohookKey` value, or undefined when unmapped. */
export function uiohookToEvdev(keycode: number): number | undefined {
  return UIOHOOK_TO_EVDEV.get(keycode);
}

const XDG_KEY_NAMES: Readonly<Record<string, string>> = {
  Ctrl: "CTRL",
  Alt: "ALT",
  Shift: "SHIFT",
  Meta: "LOGO",
  Space: "space",
  Backspace: "BackSpace",
  Tab: "Tab",
  Enter: "Return",
  CapsLock: "Caps_Lock",
  Escape: "Escape",
  PageUp: "Page_Up",
  PageDown: "Page_Down",
  End: "End",
  Home: "Home",
  ArrowLeft: "Left",
  ArrowUp: "Up",
  ArrowRight: "Right",
  ArrowDown: "Down",
  Insert: "Insert",
  Delete: "Delete",
  Semicolon: "semicolon",
  Equal: "equal",
  Comma: "comma",
  Minus: "minus",
  Period: "period",
  Slash: "slash",
  Backquote: "grave",
  BracketLeft: "bracketleft",
  Backslash: "backslash",
  BracketRight: "bracketright",
  Quote: "apostrophe",
  Numpad0: "KP_0",
  Numpad1: "KP_1",
  Numpad2: "KP_2",
  Numpad3: "KP_3",
  Numpad4: "KP_4",
  Numpad5: "KP_5",
  Numpad6: "KP_6",
  Numpad7: "KP_7",
  Numpad8: "KP_8",
  Numpad9: "KP_9",
  NumpadMultiply: "KP_Multiply",
  NumpadAdd: "KP_Add",
  NumpadSubtract: "KP_Subtract",
  NumpadDecimal: "KP_Decimal",
  NumpadDivide: "KP_Divide",
};

/** Converts a Kalandra hotkey such as `"Ctrl + D"` to an XDG Shortcuts Spec trigger (`"CTRL+d"`). */
export function shortcutToXdgTrigger(shortcut: string): string {
  return shortcut
    .split(" + ")
    .map((key) => {
      const mapped = XDG_KEY_NAMES[key];
      if (mapped !== undefined) return mapped;
      if (/^[A-Z]$/.test(key)) return key.toLowerCase();
      return key;
    })
    .join("+");
}

function portalSlug(value: string): string {
  if (!value) return "empty";
  const ascii = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (ascii && ascii === value.toLowerCase()) return ascii;
  const hash = crypto
    .createHash("sha256")
    .update(value, "utf8")
    .digest("hex")
    .slice(0, 8);
  return ascii ? `${ascii}-${hash}` : hash;
}

/** Builds a stable portal shortcut ID keyed by the semantic Kalandra action rather than the key combo. */
export function shortcutPortalId(entry: ShortcutAction): string {
  const { action } = entry;
  if (action.type === "toggle-overlay") return "kalandra-toggle-overlay";
  if (action.type === "copy-item") {
    const suffix = action.focusOverlay ? "-locked" : "";
    return `kalandra-copy-item-${portalSlug(action.target)}${suffix}`;
  }
  if (action.type === "trigger-event") {
    return `kalandra-trigger-event-${portalSlug(action.target)}`;
  }
  if (action.type === "stash-search") {
    return `kalandra-stash-search-${portalSlug(action.text)}`;
  }
  return `kalandra-paste-in-chat-${portalSlug(action.text)}`;
}

/** Builds a human-readable label for an XDG global shortcut entry. */
export function shortcutDescription(entry: ShortcutAction): string {
  const { action } = entry;
  if (action.type === "toggle-overlay") return "Toggle Kalandra overlay";
  if (action.type === "copy-item") {
    if (action.target === "price-check") {
      return action.focusOverlay
        ? "Kalandra price check (without auto-hide)"
        : "Kalandra price check (auto-hide)";
    }
    return `Kalandra ${action.target}`;
  }
  if (action.type === "trigger-event") return `Kalandra ${action.target}`;
  if (action.type === "stash-search") {
    return `Kalandra stash search (${action.text})`;
  }
  return `Kalandra chat (${action.text})`;
}
