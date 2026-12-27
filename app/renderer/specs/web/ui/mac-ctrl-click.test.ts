import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clickWithCtrlOnMac } from "@/web/ui/mac-ctrl-click";

const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Electron/44.9.3 Safari/537.36";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Electron/44.9.3 Safari/537.36";

/** The browser's event, of which Node.js has none. */
class FakeMouseEvent extends Event {
  readonly button: number;
  readonly ctrlKey: boolean;
  readonly clientX: number;
  constructor(type: string, init: MouseEventInit = {}) {
    super(type, init);
    this.button = init.button ?? 0;
    this.ctrlKey = init.ctrlKey ?? false;
    this.clientX = init.clientX ?? 0;
  }
}

/** Sends a context menu event to a page of this browser, and returns it with the clicks that follow. */
function press(userAgent: string, init: MouseEventInit) {
  const page = new EventTarget();
  const clicks: MouseEvent[] = [];
  page.addEventListener("click", (e) => clicks.push(e as MouseEvent));
  clickWithCtrlOnMac(page, userAgent);
  const event = new FakeMouseEvent("contextmenu", {
    cancelable: true,
    ...init,
  });
  page.dispatchEvent(event);
  return { clicks, isStopped: event.defaultPrevented };
}

beforeEach(() => {
  vi.stubGlobal("MouseEvent", FakeMouseEvent);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a press of the left button with Ctrl", () => {
  it("is one click without Ctrl at the same place on a Mac, and opens no menu", () => {
    const { clicks, isStopped } = press(MAC, { ctrlKey: true, clientX: 40 });

    expect(clicks).toHaveLength(1);
    expect(clicks[0]).toMatchObject({ ctrlKey: false, clientX: 40 });
    expect(isStopped).toBe(true);
  });

  it.each([
    ["the right button on a Mac", MAC, { ctrlKey: true, button: 2 }],
    ["a press without Ctrl on a Mac", MAC, { ctrlKey: false }],
    ["Windows, which sends the click itself", WINDOWS, { ctrlKey: true }],
  ])("is not made from %s", (_, userAgent, init) => {
    expect(press(userAgent, init)).toEqual({ clicks: [], isStopped: false });
  });
});
