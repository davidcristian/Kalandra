import { OverlayController } from "electron-overlay-window";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "../src/RemoteLogger";
import { HostClipboard } from "../src/shortcuts/HostClipboard";
import { stashSearch, typeInChat } from "../src/shortcuts/text-box";
import { GameWindow } from "../src/windowing/GameWindow";
import { OverlayWindow } from "../src/windowing/OverlayWindow";
import { chat } from "./fake-chat";
import { FakeServer } from "./fake-server";

vi.mock("electron", async () => {
  const { chat } = await import("./fake-chat");
  return { BrowserWindow: Object, clipboard: chat.clipboard };
});

vi.mock("uiohook-napi", async () => {
  const { chat, Key } = await import("./fake-chat");
  return { uIOhook: chat, UiohookKey: Key };
});

vi.mock("electron-overlay-window", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    OVERLAY_WINDOW_OPTS: {},
    OverlayController: {
      events: new EventEmitter(),
      activateOverlay: () => {},
      focusTarget: () => {},
    },
  };
});

const PLATFORM = process.platform;
const ITEM_TEXT = "Item Class: Rings\nRarity: Rare\nGale Loop\nAmethyst Ring";

let logger: Logger;
let game: GameWindow;
let overlay: OverlayWindow;
let clipboard: HostClipboard;

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
  onPlatform("linux");
  chat.reset();
  logger = new Logger(new FakeServer());
  game = new GameWindow();
  // The overlay window object then creates no BrowserWindow
  process.argv.push("--no-overlay");
  overlay = new OverlayWindow(new FakeServer(), logger, game);
  process.argv.pop();
  game.on("active-change", (isActive) => {
    chat.hasFocus = isActive;
  });
  game.isActive = true;
  clipboard = new HostClipboard(logger);
});

afterEach(() => {
  game.removeAllListeners();
  OverlayController.events.removeAllListeners();
  vi.useRealTimers();
  onPlatform(PLATFORM);
});

/** Presses the hotkey of a chat command. */
function press(text: string, send = true) {
  void typeInChat(text, send, clipboard, overlay);
}

/** Copies an item from a game that puts `copied` on the clipboard, or nothing for null, and returns its text or error. */
async function copyItem(copied: string | null): Promise<unknown> {
  return await clipboard
    .readItemText(() => {
      if (copied !== null) chat.clipboardText = copied;
    })
    .catch((error: unknown) => error);
}

const RESTORE_LAST_CHAT = ["Enter", "ArrowUp", "ArrowUp", "Escape"];

/** The keys of each kind of command: those that open the chat, those that fill the box, and those after the send. */
function keysOf(ctrl: "Ctrl" | "Meta") {
  return [
    ["/hideout", ["Enter"], [`${ctrl} + V`]],
    ["#trade WTB", ["Enter"], [`${ctrl} + V`]],
    ["hi", ["Enter"], [`${ctrl} + A`, `${ctrl} + V`]],
    ["@last ty", [`${ctrl} + Enter`], [`${ctrl} + V`]],
    ["@last /ty", [`${ctrl} + Enter`], [`${ctrl} + V`]],
    [
      "/invite @last",
      [`${ctrl} + Enter`],
      ["Home", "Home", "Delete", `${ctrl} + V`],
    ],
  ] as const;
}

const at = (time: number, keys: readonly string[]) =>
  keys.map((key) => [time, key]);

describe.each([
  ["win32", "Ctrl"],
  ["darwin", "Meta"],
] as const)("a chat command on %s", (platform, ctrl) => {
  it.each(keysOf(ctrl))(
    "presses every key of %j at once",
    async (text, open, fill) => {
      onPlatform(platform);

      press(text);
      await vi.advanceTimersByTimeAsync(1000);

      expect(chat.pressed).toEqual(
        at(0, [...open, ...fill, "Enter", ...RESTORE_LAST_CHAT]),
      );
    },
  );

  it.each(keysOf(ctrl))(
    "leaves %j in the box without send",
    async (text, open, fill) => {
      onPlatform(platform);

      press(text, false);
      await vi.advanceTimersByTimeAsync(1000);

      expect(chat.pressed).toEqual(at(0, [...open, ...fill]));
    },
  );

  it("takes the next command 120 ms after the last one", async () => {
    onPlatform(platform);

    press("first");
    await vi.advanceTimersByTimeAsync(119);
    press("dropped");
    await vi.advanceTimersByTimeAsync(1);
    press("second");
    await vi.advanceTimersByTimeAsync(0);

    expect(chat.sent).toEqual(["first", "second"]);
  });
});

describe("a chat command on Linux", () => {
  beforeEach(() => {
    chat.openDelay = 140;
  });

  it.each(keysOf("Ctrl"))(
    "fills the box with %j 150 ms after it opens the chat",
    async (text, open, fill) => {
      press(text);
      await vi.advanceTimersByTimeAsync(1000);

      const after = text.startsWith("/") ? [] : RESTORE_LAST_CHAT;
      expect(chat.pressed).toEqual([
        ...at(0, open),
        ...at(150, [...fill, "Enter", ...after]),
      ]);
    },
  );

  it.each([
    ["/hideout", "/hideout"],
    ["@last ty", "@UltraSkillPlayer ty"],
    ["/invite @last", "/invite UltraSkillPlayer "],
    ["hi", "hi"],
  ])("sends %j from a box that opens late", async (text, sent) => {
    chat.draft = text === "hi" ? "unsent words" : "";

    press(text);
    await vi.advanceTimersByTimeAsync(1000);

    expect(chat.sent).toEqual([sent]);
  });

  it("leaves the text in the box without send", async () => {
    press("/invite @last", false);
    await vi.advanceTimersByTimeAsync(1000);

    expect(chat.input).toBe("/invite UltraSkillPlayer ");
    expect(chat.sent).toEqual([]);
  });

  it("does not open the chat again after a command, which can load an area", async () => {
    press("/hideout");
    await vi.advanceTimersByTimeAsync(1000);

    expect(chat.input).toBeNull();
    expect(chat.draft).toBe("");
  });

  it("drops the hotkeys pressed until 120 ms after the paste", async () => {
    press("first");
    await vi.advanceTimersByTimeAsync(100);
    press("dropped");
    void stashSearch("dropped", clipboard, overlay);
    await vi.advanceTimersByTimeAsync(169);
    press("dropped");
    await vi.advanceTimersByTimeAsync(1);
    press("second");
    await vi.advanceTimersByTimeAsync(1000);

    expect(chat.sent).toEqual(["first", "second"]);
  });
});

describe("a chat command on Linux whose wait is disturbed", () => {
  it("types nothing into another program that gets the focus", async () => {
    press("hi");
    await vi.advanceTimersByTimeAsync(100);
    game.isActive = false;
    await vi.advanceTimersByTimeAsync(1000);

    expect(chat.elsewhere).toEqual([]);
    expect(chat.sent).toEqual([]);
    expect(logger.history).toContain(
      "warn [Overlay] Skipped the rest of a chat command because the game window does not have the focus",
    );
  });

  it("leaves an overlay open that the user opened, and types nothing into it", async () => {
    press("hi");
    await vi.advanceTimersByTimeAsync(100);
    overlay.toggleActiveState();
    await vi.advanceTimersByTimeAsync(1000);

    expect(overlay.isInteractable).toBe(true);
    expect(chat.elsewhere).toEqual([]);
  });

  it("types the next command after one that lost the focus", async () => {
    press("first");
    game.isActive = false;
    await vi.advanceTimersByTimeAsync(1000);
    chat.input = null;
    game.isActive = true;
    press("second");
    await vi.advanceTimersByTimeAsync(1000);

    expect(chat.sent).toEqual(["second"]);
  });

  it.each([true, false])(
    "copies an item during the wait and sends the command, with Restore clipboard %s",
    async (restores) => {
      clipboard.updateOptions(restores);

      press("/hideout");
      await vi.advanceTimersByTimeAsync(50);
      const copied = copyItem(ITEM_TEXT);
      await vi.advanceTimersByTimeAsync(1000);

      expect(await copied).toBe(ITEM_TEXT);
      expect(chat.sent).toEqual(["/hideout"]);
      expect(chat.clipboardText).toBe("/hideout");
    },
  );

  it.each([ITEM_TEXT, null])(
    "sends the command when a copy of %j has not ended at the paste",
    async (copied) => {
      press("/hideout");
      await vi.advanceTimersByTimeAsync(130);
      void copyItem(copied);
      await vi.advanceTimersByTimeAsync(1000);

      expect(chat.sent).toEqual(["/hideout"]);
      expect(chat.clipboardText).toBe("/hideout");
    },
  );

  it("sends the command when a copy before it puts the user's text back", async () => {
    chat.clipboardText = "password";
    clipboard.updateOptions(true);

    void copyItem(null);
    await vi.advanceTimersByTimeAsync(420);
    press("/exit");
    await vi.advanceTimersByTimeAsync(120);
    expect(chat.clipboardText).toBe("password");
    await vi.advanceTimersByTimeAsync(1000);

    expect(chat.sent).toEqual(["/exit"]);
  });

  it("keeps a new text on the clipboard for 150 ms before the paste", async () => {
    press("/exit");
    await vi.advanceTimersByTimeAsync(100);
    chat.clipboardText = "password";
    await vi.advanceTimersByTimeAsync(1000);

    expect(chat.pressed).toEqual([
      [0, "Enter"],
      [300, "Ctrl + V"],
      [300, "Enter"],
    ]);
  });

  it("pastes nothing when the clipboard has another text to the end", async () => {
    press("/exit");
    await vi.advanceTimersByTimeAsync(100);
    chat.clipboardText = "password";
    await vi.advanceTimersByTimeAsync(100);
    chat.clipboardText = "password";
    await vi.advanceTimersByTimeAsync(1000);

    expect(chat.pressed).toEqual([[0, "Enter"]]);
    expect(logger.history).toContain(
      "error [Clipboard] Another text replaced a chat command before its paste",
    );
  });
});
