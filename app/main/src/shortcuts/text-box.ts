import { UiohookKey as Key } from "uiohook-napi";
import process from "process";
import { type HostClipboard, wait } from "./HostClipboard";
import {
  type ClipboardBackend,
  type KeySender,
  uiohookKeySender,
} from "./input-backend";
import type { OverlayWindow } from "../windowing/OverlayWindow";

const PLACEHOLDER_LAST = "@last";
const AUTO_CLEAR = [
  "#", // Global
  "%", // Party
  "@", // Whisper
  "$", // Trade
  "&", // Guild
  "/", // Command
];

// Under Proton the game's chat box gets the focus some time after Enter: 150 ms was the shortest wait that always worked
// for the player who measured it
const LINUX_CHAT_FOCUS_MS = 150;

export async function typeInChat(
  text: string,
  send: boolean,
  clipboard: HostClipboard,
  overlay: Pick<OverlayWindow, "hasGameFocusFor">,
  keys: KeySender = uiohookKeySender,
) {
  // No restore: main cannot see when the game pastes, and a game that pastes after a restore
  // pastes the previous text, which an Enter then sends to chat
  await clipboard.throttle(async (clipboard) => {
    const modifiers = process.platform === "darwin" ? [Key.Meta] : [Key.Ctrl];
    const isLinux = process.platform === "linux";
    const isCommand = text.startsWith("/");
    let editChat = () => {};

    if (text === PLACEHOLDER_LAST || text.startsWith(`${PLACEHOLDER_LAST} `)) {
      text = text.slice(`${PLACEHOLDER_LAST} `.length);
      await clipboard.writeText(text);
      keys.keyTap(Key.Enter, modifiers);
    } else if (text.endsWith(PLACEHOLDER_LAST)) {
      text = text.slice(0, -PLACEHOLDER_LAST.length);
      await clipboard.writeText(text);
      keys.keyTap(Key.Enter, modifiers);
      editChat = () => {
        keys.keyTap(Key.Home);
        // press twice to focus input when using controller
        keys.keyTap(Key.Home);
        keys.keyTap(Key.Delete);
      };
    } else {
      await clipboard.writeText(text);
      keys.keyTap(Key.Enter);
      if (!AUTO_CLEAR.includes(text[0])) {
        editChat = () => {
          keys.keyTap(Key.A, modifiers);
        };
      }
    }

    if (isLinux) {
      await waitForChat(clipboard, text);
      if (!overlay.hasGameFocusFor("the rest of a chat command")) return;
    }

    editChat();
    keys.keyTap(Key.V, modifiers);
    if (!send) return;

    keys.keyTap(Key.Enter);
    // The loading screen after a command such as /hideout takes some of the next keys and leaves the chat open
    if (isLinux && isCommand) return;
    // restore the last chat
    keys.keyTap(Key.Enter);
    keys.keyTap(Key.ArrowUp);
    keys.keyTap(Key.ArrowUp);
    keys.keyTap(Key.Escape);
  });
}

/** Waits until the chat box has the focus, with `text` on the clipboard also when the copy of an item replaced it. */
async function waitForChat(clipboard: ClipboardBackend, text: string) {
  await wait(LINUX_CHAT_FOCUS_MS);
  if ((await clipboard.readText()) === text) return;
  await clipboard.writeText(text);
  // A paste right after a write can still paste the text from before it, which can be a password
  await wait(LINUX_CHAT_FOCUS_MS);
  if ((await clipboard.readText()) !== text) {
    throw new Error("Another text replaced a chat command before its paste");
  }
}

export async function stashSearch(
  text: string,
  clipboard: HostClipboard,
  overlay: OverlayWindow,
  keys: KeySender = uiohookKeySender,
) {
  // No restore, as for a chat command: a game that pastes after a restore pastes the previous text
  await clipboard.throttle(async (clipboard) => {
    if (!overlay.focusGameFor("a stash search")) return;
    await clipboard.writeText(text);
    keys.keyTap(Key.F, [Key.Ctrl]);

    keys.keyTap(Key.V, [process.platform === "darwin" ? Key.Meta : Key.Ctrl]);
    keys.keyTap(Key.Enter);
  });
}
