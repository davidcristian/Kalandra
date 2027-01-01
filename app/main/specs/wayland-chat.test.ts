import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "../src/RemoteLogger";
import { HostClipboard, wait } from "../src/shortcuts/HostClipboard";
import { typeInChat } from "../src/shortcuts/text-box";
import type { DbusClient } from "../src/wayland/dbus-client";
import { type DbusDict, dbusString, variant } from "../src/wayland/dbus-wire";
import { portalRequestPath, variantField } from "../src/wayland/portal-request";
import { PortalTokenStore } from "../src/wayland/portal-tokens";
import { RemoteDesktopKeySender } from "../src/wayland/remote-desktop";
import { chat, Key } from "./fake-chat";
import { FakeDbusDaemon } from "./fake-dbus";
import { FakeServer } from "./fake-server";

vi.mock("electron", async () => {
  const { chat } = await import("./fake-chat");
  return { clipboard: chat.clipboard, globalShortcut: {}, safeStorage: {} };
});

vi.mock("uiohook-napi", async () => {
  const { hook, Key } = await import("./fake-hook");
  return { uIOhook: hook, UiohookKey: Key };
});

const REMOTE_DESKTOP = "org.freedesktop.portal.RemoteDesktop";
const PLATFORM = process.platform;

/** The keys of the chat box by their codes in Linux's `input-event-codes.h`. */
const CHAT_KEYS = new Map([
  [1, Key.Escape],
  [28, Key.Enter],
  [30, Key.A],
  [47, Key.V],
  [102, Key.Home],
  [103, Key.ArrowUp],
  [111, Key.Delete],
]);
const CTRL = 29;

let dbus: DbusClient;
let keys: RemoteDesktopKeySender;
let replyDelay: number;

/** Gives the chat box each key that the portal gets, and allows the keyboard access that main asks for. */
function startPortal(): FakeDbusDaemon {
  const daemon = new FakeDbusDaemon();
  const allow = (member: string, optionsAt: number, results: DbusDict) => {
    daemon.handle(REMOTE_DESKTOP, member, ({ body }) => {
      const token = variantField(body[optionsAt] as DbusDict, "handle_token");
      const request = portalRequestPath(daemon.uniqueName, dbusString(token));
      queueMicrotask(() => {
        daemon.emitSignal(
          request,
          "org.freedesktop.portal.Request",
          "Response",
          "ua{sv}",
          [0, results],
        );
      });
      return { signature: "o", body: [request] };
    });
  };
  allow("CreateSession", 0, { session_handle: variant("s", "/session/1") });
  allow("SelectDevices", 1, {});
  allow("Start", 2, { restore_token: variant("s", "token") });

  let isCtrlDown = false;
  daemon.handle(REMOTE_DESKTOP, "NotifyKeyboardKeycode", async ({ body }) => {
    const [, , code, state] = body;
    const isDown = state === 1;
    const key = CHAT_KEYS.get(Number(code));
    if (code === CTRL) isCtrlDown = isDown;
    else if (!key) throw new Error(`The chat box has no key ${Number(code)}`);
    else if (isDown) chat.keyTap(key, isCtrlDown ? [Key.Ctrl] : []);
    await wait(replyDelay);
    return {};
  });
  return daemon;
}

beforeEach(async () => {
  vi.useFakeTimers();
  Object.defineProperty(process, "platform", { value: "linux" });
  chat.reset();
  chat.openDelay = 140;
  replyDelay = 1;
  const logger = new Logger(new FakeServer());
  const tokens = new PortalTokenStore("unused", logger, {
    isEncryptionAvailable: () => false,
    encryptString: (text) => Buffer.from(text),
    decryptString: (encrypted) => encrypted.toString(),
  });
  dbus = await startPortal().connectClient();
  keys = new RemoteDesktopKeySender(dbus, tokens, logger);
  keys.setActive(true);
  await keys.configure();
});

afterEach(() => {
  dbus.close();
  vi.useRealTimers();
  Object.defineProperty(process, "platform", { value: PLATFORM });
});

async function type(text: string) {
  const clipboard = new HostClipboard(new Logger(new FakeServer()));
  void typeInChat(text, true, clipboard, { hasGameFocusFor: () => true }, keys);
  await vi.advanceTimersByTimeAsync(3000);
}

describe("a chat command on Wayland", () => {
  it.each([
    ["/hideout", "/hideout"],
    ["#trade WTB", "#trade WTB"],
    ["hi", "hi"],
    ["@last ty", "@UltraSkillPlayer ty"],
    ["/invite @last", "/invite UltraSkillPlayer "],
    ["hi @last", "hi UltraSkillPlayer "],
  ])(
    "sends %j as the game expects it, and closes the chat",
    async (text, sent) => {
      chat.draft = text === "hi" ? "unsent words" : "";

      await type(text);

      expect(chat.sent).toEqual([sent]);
      expect(chat.input).toBeNull();
    },
  );

  it("presses every key of the longest command on a desktop that takes 30 ms for each", async () => {
    replyDelay = 30;

    await type("hi @last");

    expect(chat.pressed.map(([, pressed]) => pressed)).toEqual([
      "Ctrl + Enter",
      "Home",
      "Home",
      "Delete",
      "Ctrl + V",
      "Enter",
      "Enter",
      "ArrowUp",
      "ArrowUp",
      "Escape",
    ]);
    expect(chat.sent).toEqual(["hi UltraSkillPlayer "]);
    expect(chat.input).toBeNull();
  });

  it("sends nothing when the desktop is so slow that the keys after Delete are too old", async () => {
    replyDelay = 120;

    await type("/invite @last");

    expect(chat.sent).toEqual([]);
    expect(chat.input).toBe("UltraSkillPlayer ");
  });
});
