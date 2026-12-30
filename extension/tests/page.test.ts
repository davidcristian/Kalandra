import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LONGEST_NEXT, LONGEST_TEXT, type Reply } from "../src/messages.ts";
import { writePlan } from "../src/searches.ts";

const ORIGIN = "https://kalandra.ashoal.com";

class FakePort {
  readonly sent: unknown[] = [];
  reply: (reply: Reply) => void = () => undefined;
  disconnect: () => void = () => undefined;
  readonly onMessage = {
    addListener: (listener: (reply: Reply) => void) => {
      this.reply = listener;
    },
  };

  readonly onDisconnect = {
    addListener: (listener: () => void) => {
      this.disconnect = listener;
    },
  };

  readonly postMessage = (message: unknown) => {
    this.sent.push(message);
  };
}

let ports: FakePort[];
let posted: unknown[];
let runtime: { id?: string };
let send: (data: unknown, event?: object) => void;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  ports = [];
  posted = [];
  const target = new EventTarget();
  const fakeWindow = {
    location: { origin: ORIGIN },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    postMessage: (data: unknown) => posted.push(data),
  };
  runtime = {
    id: "extension",
    ...{
      getManifest: () => ({ version: "1.2.3" }),
      connect: () => {
        const port = new FakePort();
        ports.push(port);
        return port;
      },
    },
  };
  vi.stubGlobal("window", fakeWindow);
  vi.stubGlobal("chrome", { runtime });
  send = (data, event = {}) => {
    const known = { data, source: fakeWindow, origin: ORIGIN };
    target.dispatchEvent(
      Object.assign(new Event("message"), { ...known, ...event }),
    );
  };
  await import("../src/page.ts");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ask = (id: number, name = "price") => ({
  to: "kalandra-extension",
  id,
  ask: name,
});

describe("the script on the page", () => {
  it("answers the page's first message itself, and starts the service worker", () => {
    send(ask(1, "hello"));
    expect(posted).toEqual([
      {
        to: "kalandra-page",
        id: 1,
        answer: "hello",
        protocol: 2,
        version: "1.2.3",
      },
    ]);
    expect(ports).toHaveLength(1);
    expect(ports[0].sent).toEqual([]);
  });

  it("passes the messages on in both directions", () => {
    send(ask(2));
    expect(ports[0].sent).toEqual([ask(2)]);
    ports[0].reply({ id: 2, answer: "waits", until: 5 });
    expect(posted).toEqual([
      { to: "kalandra-page", id: 2, answer: "waits", until: 5 },
    ]);
  });

  it("reads only the messages that this page sends to it", () => {
    send(ask(1), { source: {} });
    send(ask(1), { origin: "https://other.example" });
    send({ ...ask(1), to: "kalandra-page" });
    send({ ...ask(1), id: "1" });
    send(null);
    send("text");
    expect(ports).toEqual([]);
  });

  /** The text that the page sends back for an account with 66,000 listings, close to the longest that it accepts. */
  const longPlan = writePlan({
    steps: [{ group: {}, oldestFirst: false }],
    seen: Array.from({ length: 66_000 }, (_, id) =>
      String(id).padStart(12, "0"),
    ),
    counted: 0,
    uncounted: 1,
  });

  it.each([
    ["a long plan", { from: longPlan }],
    ["a text of only quotes", { from: '"'.repeat(LONGEST_NEXT) }],
    ["a text of only line ends", { text: "\n".repeat(LONGEST_TEXT) }],
    [
      "the longest IDs",
      {
        query: "q".repeat(2000),
        ids: Array.from({ length: 10 }, () => "i".repeat(100)),
      },
    ],
  ])("passes on the longest messages of the page: %s", (_, fields) => {
    const known = { account: "a".repeat(60), league: "l".repeat(100) };
    const message = { ...ask(1), protocol: 2, ...known, ...fields };
    send(message);
    expect(ports[0].sent).toEqual([message]);
  });

  it("says at once that it failed for a message that is too long", () => {
    const withText = (length: number, name: string) => {
      const empty = JSON.stringify({ ...ask(1), [name]: "" }).length;
      return { ...ask(1), [name]: "x".repeat(length - empty) };
    };
    const tooLong = [
      { ...ask(1, "find"), from: "x".repeat(1_000_001) },
      withText(2_050_001, "text"),
      withText(2_050_001, "other"),
      { ...ask(1, "hello"), other: "x".repeat(2_050_000) },
    ];
    for (const message of tooLong) send(message);
    expect(ports).toEqual([]);
    const failed = { answer: "failed", reason: "trade-site", until: null };
    expect(posted).toEqual(
      tooLong.map(() => ({ to: "kalandra-page", id: 1, ...failed })),
    );
    const longest = [
      { ...ask(2, "find"), from: "x".repeat(1_000_000) },
      withText(2_050_000, "text"),
    ];
    for (const message of longest) send(message);
    expect(ports[0].sent).toEqual(longest);
    expect(posted).toHaveLength(tooLong.length);
  });

  it("drops a message that cannot be written as JSON, and goes on", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    send({ ...ask(1), text: 1n });
    expect(ports).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
    send(ask(2));
    expect(ports[0].sent).toEqual([ask(2)]);
  });

  it("keeps the service worker running until the last answer", () => {
    send(ask(1));
    send(ask(2));
    const alive = () =>
      ports[0].sent.filter(
        (message) => (message as { ask: string }).ask === "alive",
      ).length;
    ports[0].reply({ id: 1, answer: "waits", until: 5 });
    ports[0].reply({ id: 1, answer: "works" });
    vi.advanceTimersByTime(20_000);
    expect(alive()).toBe(1);
    ports[0].reply({ id: 1, answer: "failed", reason: "blocked", until: 5 });
    vi.advanceTimersByTime(20_000);
    expect(alive()).toBe(2);
    ports[0].reply({ id: 2, answer: "failed", reason: "blocked", until: 5 });
    vi.advanceTimersByTime(60_000);
    expect(alive()).toBe(2);
    send(ask(3));
    send(ask(4, "stop"));
    vi.advanceTimersByTime(60_000);
    expect(alive()).toBe(2);
  });

  it("connects again after the browser stopped the service worker", () => {
    send(ask(1));
    ports[0].disconnect();
    send(ask(2));
    expect(ports).toHaveLength(2);
    expect(ports[1].sent).toEqual([ask(2)]);
  });

  it("does nothing after the extension was removed or updated", () => {
    delete runtime.id;
    send({ ...ask(1), from: "x".repeat(1_000_001) });
    send(ask(1, "hello"));
    runtime.id = "extension";
    send(ask(2, "hello"));
    expect([ports, posted]).toEqual([[], []]);
  });
});
