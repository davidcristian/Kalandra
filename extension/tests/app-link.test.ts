import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADDRESS_ERROR, type LinkReply } from "@ipc/browser-link";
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
    expect([socket.sent, browser.calls]).toEqual([["{}", "{}", "{}"], 3]);
    socket.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect([socket.sent.length, browser.calls]).toEqual([3, 3]);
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
    "https://www.pathofexile.com/api/trade2/search/..%2F..%2F..%2Fmy-account",
    "https://www.pathofexile.com/api/trade2/search/..%5C..%5Cmy-account",
    "https://www.pathofexile.com/api/trade2/search/a%2Fb",
    "https://www.pathofexile.com/api/trade2/exchange/x;a=b",
    "https://www.pathofexile.com/api/trade2/search/x%3Fa=b%23c",
    "https://www.pathofexile.com/api/trade2/search/x%00",
    "https://www.pathofexile.com/api/trade2/search/x%0d%0aSet-Cookie:a",
    "https://www.pathofexile.com/api/trade2/search/x%",
    "https://www.pathofexile.com/api/trade2/search/Standard?account=other",
    "https://www.pathofexile.com/api/trade2/fetch/ab12?query=x&other=y",
    "https://www.pathofexile.com/api/trade2/fetch/ab12",
    "https://user:pw@www.pathofexile.com/api/trade2/search/Standard",
  ])(
    "is refused for %s, with the error that the app looks for",
    async (url) => {
      const reply = await ask(await connected(), { url });
      expect(reply).toEqual({
        id: 5,
        error: `${ADDRESS_ERROR} The extension does not request ${new URL(url).href}`,
      });
      expect(browser.requests).toEqual([]);
    },
  );

  it.each([
    [{}, "extension"],
    [{ isAppraiser: true }, "extension-appraiser"],
    [{ isAppraiser: "yes" }, "extension"],
  ])("with %j names itself %s to the trade site", async (request, name) => {
    await ask(await connected(), request);
    const [{ init }] = browser.requests;
    expect(new Headers(init?.headers).get("X-Kalandra")).toBe(name);
  });

  it("is refused for text that is no address", async () => {
    const reply = await ask(await connected(), { url: "no address" });
    expect(reply).toEqual({ id: 5, error: expect.any(String) });
    expect(browser.requests).toEqual([]);
  });

  it.each([
    "https://www.pathofexile.com/api/trade2/search/Rise%20of%20the%20Abyssal",
    "https://www.pathofexile.com/api/trade2/exchange/HC%20Standard",
    "https://www.pathofexile.com/api/trade2/search/Name%20(PL12345)",
    "https://jp.pathofexile.com/api/trade2/search/%E3%82%B9%E3%82%BF%E3%83%B3%E3%83%80%E3%83%BC%E3%83%89",
    "https://www.pathofexile.com/api/trade2/fetch/ab12,cd34?query=ef-56",
  ])("is sent for %s", async (url) => {
    browser.site.failure = new Response('{"id":"x"}', { status: 200 });
    const reply = await ask(await connected(), { url });
    expect(reply).toMatchObject({ id: 5, status: 200 });
    expect(browser.requests.map((request) => request.url)).toEqual([url]);
  });

  it.each([
    "Who's Next? #1 (PL12345)",
    "Salt & Pepper, 50%!",
    "v0.5",
    "...",
    "a=b;c:d@e+f$g|h",
    "[Best] <League> {of} ^`~*_",
    "Лига «Ночь»",
    "スタンダード",
    "ลีก",
    "🔥 League",
    "50%25 faster",
    "l".repeat(100),
  ])("is sent for the league %s", async (league) => {
    browser.site.failure = new Response('{"id":"x"}', { status: 200 });
    const url = `https://www.pathofexile.com/api/trade2/search/${encodeURIComponent(league)}`;
    const reply = await ask(await connected(), { url });
    expect(reply).toMatchObject({ id: 5, status: 200 });
    const [sent, ...others] = browser.requests.map((request) => request.url);
    expect(others).toEqual([]);
    const parts = new URL(sent).pathname.split("/");
    expect(parts).toHaveLength(5);
    expect(decodeURIComponent(parts[4])).toBe(league);
  });

  it.each([
    ["a slash", "a/b"],
    ["a slash that is encoded once more", "a%2Fb"],
    ["a slash that is encoded twice more", "a%252fb"],
    ["a slash after a wrong code", "a%zz%2Fb"],
    ["a backslash", "a\\b"],
    ["a backslash that is encoded once more", "a%5cb"],
    ["the folder above", ".."],
    ["the folder above, encoded once more", "%2E%2e"],
    ["the folder above, encoded in part", ".%2E"],
    ["the same folder", "."],
    ["the same folder, encoded once more", "%2e"],
    ["a line end", "a\nb"],
    ["a line end that is encoded once more", "a%0Ab"],
    ["the control character 0", "a\0"],
    ["the control character 0x7F", "a\x7F"],
    ["the control character 0x85", "a\x85"],
    ["101 characters", "l".repeat(101)],
  ])("is refused for a league with %s", async (_, league) => {
    for (const kind of ["search", "exchange"]) {
      const url = `https://www.pathofexile.com/api/trade2/${kind}/${encodeURIComponent(league)}`;
      const reply = await ask(await connected(), { url });
      expect(reply).toEqual({ id: 5, error: expect.any(String) });
    }
    expect(browser.requests).toEqual([]);
  });

  it.each([
    ["a character that is not encoded", "a&b"],
    ["a letter that is encoded", "%61b"],
    ["small letters in a code", "a%3fb"],
    ["a byte that is no text", "a%FF"],
  ])("is refused for a league with %s", async (_, part) => {
    const url = `https://www.pathofexile.com/api/trade2/search/${part}`;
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
    // The site counted 7, and the extension knows of 9 and of this one
    expect(ofIp?.releases).toHaveLength(10);
    expect(limits.search.map(({ max }) => max)).toEqual(
      expect.arrayContaining([3, 60]),
    );
  });

  it("goes out one at a time, as fast as the limits of the trade site allow", async () => {
    browser.site.failure = new Response("{}", {
      headers: {
        "x-rate-limit-rules": "Ip",
        "x-rate-limit-ip": "1:5:60",
        "x-rate-limit-ip-state": "1:5:0",
      },
    });
    const socket = await connected();
    for (const id of [1, 2, 3]) {
      socket.receive({ id, url: SEARCH, method: "POST", body: BODY });
    }
    await vi.advanceTimersByTimeAsync(4000);
    expect(browser.requests).toHaveLength(1);
    // The window of 5 seconds is longer by the delay that the settings add to each one
    await vi.advanceTimersByTimeAsync(6000);
    expect(browser.requests).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(browser.requests).toHaveLength(3);
    expect(socket.replies.map(({ id }) => id)).toEqual([1, 2, 3]);
  });

  it.each([
    ["search", SEARCH],
    ["exchange", "https://www.pathofexile.com/api/trade2/exchange/Standard"],
    ["fetch", "https://www.pathofexile.com/api/trade2/fetch/ab12?query=cd"],
  ])(
    "waits for the %s that the stash page sent before it",
    async (kind, url) => {
      const releases = [Date.now() + 4000];
      browser.stored = {
        limits: {
          [kind]: [{ max: 1, window: 10, releases, blockedUntil: null }],
        },
      };
      const socket = await connected();
      socket.receive({ id: 5, url, method: "POST", body: BODY });
      await vi.advanceTimersByTimeAsync(3900);
      expect(browser.requests).toEqual([]);
      await vi.advanceTimersByTimeAsync(200);
      expect(browser.requests).toHaveLength(1);
    },
  );

  it("is not sent when the limits allow none in the time that the app waits", async () => {
    const releases = [Date.now() + 60_000];
    browser.stored = {
      limits: {
        search: [{ max: 1, window: 60, releases, blockedUntil: null }],
      },
    };
    const reply = await ask(await connected(), { body: BODY });
    expect(reply).toEqual({
      id: 5,
      error: "The trade site's limits allow no request now",
    });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(browser.requests).toEqual([]);
  });

  it("is not sent while the trade site blocks requests", async () => {
    browser.stored = {
      limits: {
        search: [
          {
            max: 60,
            window: 300,
            releases: [],
            blockedUntil: Date.now() + 90_000,
          },
        ],
      },
    };
    const reply = await ask(await connected(), { body: BODY });
    expect(reply).toMatchObject({ id: 5, error: expect.any(String) });
    expect(browser.requests).toEqual([]);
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
