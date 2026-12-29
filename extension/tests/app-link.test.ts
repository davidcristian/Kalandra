import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LinkReply } from "@ipc/browser-link";
import { FakeBrowser } from "./support.ts";

const APP = "http://127.0.0.1:28413/browser-link";
const SEARCH = "https://www.pathofexile.com/api/trade2/search/Standard";
const BODY = '{"query":{}}';
const SIGNED_IN = {
  "x-rate-limit-rules": "Account,Ip",
  "x-rate-limit-account": "3:5:60",
  "x-rate-limit-account-state": "1:5:0",
  "x-rate-limit-ip": "60:300:1800",
  "x-rate-limit-ip-state": "7:300:0",
};

/** Stands in for the browser's WebSocket to the app. */
class FakeSocket extends EventTarget {
  static readonly OPEN = 1;
  static opened: FakeSocket[] = [];
  readyState = 1;
  readonly sent: string[] = [];

  constructor(readonly url: string) {
    super();
    FakeSocket.opened.push(this);
  }

  send(text: string): void {
    this.sent.push(text);
  }

  receive(message: unknown): void {
    const data =
      typeof message === "string" ? message : JSON.stringify(message);
    this.dispatchEvent(new MessageEvent("message", { data }));
  }

  close(): void {
    this.readyState = 3;
    this.dispatchEvent(new Event("close"));
  }

  get replies(): LinkReply[] {
    return this.sent
      .filter((text) => text !== "{}")
      .map((text) => JSON.parse(text) as LinkReply);
  }
}

let browser: FakeBrowser;
let connectToApp: () => Promise<void>;
let lookForApp: () => void;
/** Whether the app runs on this computer. */
let isRunning: boolean;
let looks: number;

async function connected(): Promise<FakeSocket> {
  await connectToApp();
  const socket = FakeSocket.opened.at(-1);
  if (!socket) throw new Error("There is no connection");
  return socket;
}

/** Sends a request of the app, and returns the reply. */
async function ask(
  socket: FakeSocket,
  request: Record<string, unknown>,
): Promise<LinkReply> {
  const before = socket.replies.length;
  socket.receive({ id: 5, url: SEARCH, method: "POST", ...request });
  await vi.waitFor(() => {
    expect(socket.replies.length).toBe(before + 1);
  });
  return socket.replies[before];
}

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 28, 12) });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  FakeSocket.opened = [];
  [isRunning, looks] = [true, 0];
  browser = new FakeBrowser();
  const { fetch } = browser;
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    if (String(url) !== APP) return await fetch(url, init);
    looks += 1;
    if (!isRunning) throw new TypeError("Failed to fetch");
    return new Response(null, { status: 204 });
  });
  vi.resetModules();
  ({ connectToApp, lookForApp } = await import("../src/app-link.ts"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the connection", () => {
  it("opens only when the app answers, and once", async () => {
    isRunning = false;
    await connectToApp();
    expect(FakeSocket.opened).toEqual([]);
    isRunning = true;
    await Promise.all([connectToApp(), connectToApp()]);
    await connectToApp();
    expect(FakeSocket.opened.map(({ url }) => url)).toEqual([
      "ws://127.0.0.1:28413/browser-link",
    ]);
    expect(looks).toBe(2);
  });

  it("opens within 5 seconds after the app starts, and starts again", async () => {
    isRunning = false;
    lookForApp();
    await vi.advanceTimersByTimeAsync(12_000);
    expect([looks, FakeSocket.opened.length]).toEqual([3, 0]);
    for (const count of [1, 2]) {
      isRunning = true;
      await vi.advanceTimersByTimeAsync(5000);
      expect(FakeSocket.opened).toHaveLength(count);
      FakeSocket.opened.at(-1)?.close();
    }
  });

  it("opens again after the app closed it", async () => {
    (await connected()).close();
    expect(await connected()).toBe(FakeSocket.opened[1]);
  });

  it("keeps the extension running while it is open", async () => {
    const socket = await connected();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(socket.sent).toEqual(["{}", "{}", "{}"]);
    socket.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(socket.sent).toHaveLength(3);
  });
});

describe("a request of the app", () => {
  it("goes to the trade site with the sign-in, and its answer goes back", async () => {
    browser.site.failure = new Response('{"id":"x"}', {
      status: 200,
      headers: {
        ...SIGNED_IN,
        "content-type": "application/json",
        "x-powered-by": "PHP",
      },
    });
    expect(await ask(await connected(), { body: BODY })).toEqual({
      id: 5,
      status: 200,
      headers: { ...SIGNED_IN, "content-type": "application/json" },
      body: '{"id":"x"}',
    });
    const [{ url, init }] = browser.requests;
    expect(url).toBe(SEARCH);
    expect(init).toMatchObject({
      method: "POST",
      body: BODY,
      credentials: "include",
    });
    const headers = new Headers(init?.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("X-Kalandra")).toBe("extension");
  });

  it.each([
    "https://www.pathofexile.com/my-account",
    "https://www.pathofexile.com/api/trade2/whisper",
    "http://www.pathofexile.com/api/trade2/search/Standard",
    "https://kalandra.ashoal.com/prices/standard.json",
    "no address",
  ])("is refused for %s", async (url) => {
    const reply = await ask(await connected(), { url });
    expect(reply).toEqual({ id: 5, error: expect.any(String) });
    expect(browser.requests).toEqual([]);
  });

  it.each([
    "no JSON",
    "[]",
    { id: "5", url: SEARCH, method: "GET" },
    { id: 5, url: 5, method: "GET" },
    { id: 5, url: SEARCH, method: "DELETE" },
  ])("is ignored as %j", async (message) => {
    const socket = await connected();
    socket.receive(message);
    await vi.advanceTimersByTimeAsync(5000);
    expect([socket.replies, browser.requests]).toEqual([[], []]);
  });

  it("gets the reason when the trade site cannot be reached", async () => {
    vi.spyOn(browser.site, "answer").mockRejectedValue(
      new TypeError("Failed to fetch"),
    );
    expect(await ask(await connected(), {})).toEqual({
      id: 5,
      error: "TypeError: Failed to fetch",
    });
  });

  it("counts for the stash page, also after the browser stopped the extension", async () => {
    const releases = Array.from({ length: 9 }, () => Date.now() + 60_000);
    browser.stored = {
      limits: {
        search: [{ max: 60, window: 302, releases, blockedUntil: null }],
      },
    };
    browser.site.failure = new Response("{}", { headers: SIGNED_IN });
    await ask(await connected(), { body: BODY });
    const { limits } = browser.stored as {
      limits: Record<string, Array<{ max: number; releases: number[] }>>;
    };
    const ofIp = limits.search.find(({ max }) => max === 60);
    // The site counted 7, and the extension knows of 9
    expect(ofIp?.releases).toHaveLength(9);
    expect(limits.search.map(({ max }) => max)).toEqual(
      expect.arrayContaining([3, 60]),
    );
  });

  it("gets no answer when the app closed the connection before it", async () => {
    const socket = await connected();
    socket.receive({ id: 5, url: SEARCH, method: "POST", body: BODY });
    socket.close();
    await vi.advanceTimersByTimeAsync(5000);
    expect(browser.requests).toHaveLength(1);
    expect(socket.replies).toEqual([]);
  });
});
