import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "../src/RemoteLogger";
import { HostClipboard } from "../src/shortcuts/HostClipboard";
import { typeInChat } from "../src/shortcuts/text-box";
import { chat } from "./fake-chat";
import { FakeServer } from "./fake-server";

vi.mock("electron", async () => {
  const { chat } = await import("./fake-chat");
  return { clipboard: chat.clipboard };
});

vi.mock("uiohook-napi", async () => {
  const { chat, Key } = await import("./fake-chat");
  return { uIOhook: chat, UiohookKey: Key };
});

const PLATFORM = process.platform;
const overlay = { hasGameFocusFor: () => true };

/** Types a command, with the waits of its platform, and returns once the next one would be typed. */
async function typeWith(clipboard: HostClipboard, text: string, send: boolean) {
  const typed = typeInChat(text, send, clipboard, overlay);
  await vi.runAllTimersAsync();
  await typed;
}

async function type(text: string, send: boolean) {
  await typeWith(new HostClipboard(new Logger(new FakeServer())), text, send);
}

beforeEach(() => {
  vi.useFakeTimers();
  chat.reset();
});

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(process, "platform", { value: PLATFORM });
});

describe.each(["win32", "darwin", "linux"])("typeInChat on %s", (platform) => {
  beforeEach(() => {
    Object.defineProperty(process, "platform", { value: platform });
  });

  it("whispers the last whisperer the text after @last and a space", async () => {
    await type("@last Good luck!", true);
    expect(chat.sent).toEqual(["@UltraSkillPlayer Good luck!"]);
  });

  it("whispers a player whose name starts with last", async () => {
    await type("@lasthope hi", true);
    expect(chat.sent).toEqual(["@lasthope hi"]);
  });

  it("opens a whisper to the last whisperer for @last alone", async () => {
    await type("@last", false);
    expect(chat.input).toBe("@UltraSkillPlayer ");
    expect(chat.sent).toEqual([]);
  });

  it("puts the last whisperer's name in place of @last at the end", async () => {
    await type("/invite @last", true);
    expect(chat.sent).toEqual(["/invite UltraSkillPlayer "]);
  });

  it("replaces unsent text in the box for text without a channel prefix", async () => {
    chat.draft = "unsent words";
    await type("hi", true);
    expect(chat.sent).toEqual(["hi"]);
  });

  it("leaves the text in the box without send", async () => {
    await type("#trade WTB", false);
    expect(chat.input).toBe("#trade WTB");
    expect(chat.sent).toEqual([]);
  });

  it("sends the command from a game that pastes after a stall with Restore clipboard on", async () => {
    chat.clipboardText = "password";
    const clipboard = new HostClipboard(new Logger(new FakeServer()));
    clipboard.updateOptions(true);
    chat.stall();

    await typeWith(clipboard, "hi", true);
    chat.resume();

    expect(chat.sent).toEqual(["hi"]);
    expect(chat.clipboardText).toBe("hi");
  });

  it("pastes the command into the box of a game that stalls with Restore clipboard on", async () => {
    chat.clipboardText = "password";
    const clipboard = new HostClipboard(new Logger(new FakeServer()));
    clipboard.updateOptions(true);
    chat.stall();

    await typeWith(clipboard, "#trade WTB", false);
    chat.resume();

    expect(chat.input).toBe("#trade WTB");
  });

  it("drops a command that comes before the last one ends", async () => {
    const clipboard = new HostClipboard(new Logger(new FakeServer()));

    void typeInChat("first", true, clipboard, overlay);
    await typeWith(clipboard, "second", true);

    expect(chat.sent).toEqual(["first"]);
  });

  it("logs a failed clipboard write and types the next command", async () => {
    const logger = new Logger(new FakeServer());
    const clipboard = new HostClipboard(logger);
    chat.clipboardError = new Error("The clipboard is locked");

    await typeWith(clipboard, "first", true);
    await typeWith(clipboard, "second", true);

    expect(logger.history).toContain(
      "error [Clipboard] The clipboard is locked",
    );
    expect(chat.sent).toEqual(["second"]);
  });
});
