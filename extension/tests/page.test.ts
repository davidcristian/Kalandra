import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Reply } from "../src/messages.ts";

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
    send(ask(1, "hello"));
    runtime.id = "extension";
    send(ask(2, "hello"));
    expect([ports, posted]).toEqual([[], []]);
  });
});
