import type { AddressInfo } from "net";
import { createServer } from "net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import {
  type BrowserLinkState,
  EXTENSION_ID,
  LINK_PATH,
  type LinkRequest,
  NO_LINK,
} from "../../ipc/browser-link";
import { BrowserLink } from "../src/browser-link";
import { Logger } from "../src/RemoteLogger";
import { FakeServer } from "./fake-server";
import { getHeaders, openSocket } from "./request";

const EXTENSION = `chrome-extension://${EXTENSION_ID}`;
const FIREFOX_ID = "b9a11d10-8fc5-48e4-80c7-5edef0bf284d";
const FIREFOX = `moz-extension://${FIREFOX_ID}`;
const SEARCH = "https://www.pathofexile.com/api/trade2/search/Standard";
const SIGNED_IN = {
  "x-rate-limit-rules": "Account,Ip",
  "x-rate-limit-account": "3:5:60",
  "x-rate-limit-ip": "8:10:60,15:60:120,60:300:1800",
};
const SIGNED_OUT = {
  "x-rate-limit-rules": "Ip",
  "x-rate-limit-ip": "5:10:60,15:60:300,30:300:1800",
};

let port = 0;
let server: FakeServer;
let logger: Logger;
let link: BrowserLink;

/** Returns a port that is free now. */
async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => {
    probe.listen(0, "127.0.0.1", resolve);
  });
  const { port: found } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return found;
}

/** Stands in for the extension: answers each request of the app with what `answer` returns. */
class FakeExtension {
  readonly requests: LinkRequest[] = [];
  answer: (request: LinkRequest) => unknown = ({ id }) => ({
    id,
    status: 200,
    headers: SIGNED_IN,
    body: "{}",
  });

  private constructor(readonly socket: WebSocket) {
    socket.on("message", (data) => {
      // eslint-disable-next-line @typescript-eslint/no-base-to-string -- the socket's default binary type gives a Buffer
      const request = JSON.parse(data.toString("utf-8")) as LinkRequest;
      this.requests.push(request);
      const reply = this.answer(request);
      if (reply === undefined) return;
      socket.send(typeof reply === "string" ? reply : JSON.stringify(reply));
    });
  }

  static async connect(): Promise<FakeExtension> {
    const count = connections();
    const socket = new WebSocket(`ws://127.0.0.1:${port}${LINK_PATH}`, {
      origin: EXTENSION,
    });
    const extension = new FakeExtension(socket);
    await vi.waitFor(() => {
      expect(connections()).toBe(count + 1);
    });
    return extension;
  }
}

const lines = (text: string) =>
  logger.history.split("\n").filter((line) => line.includes(text));
const connections = () => lines("A browser is connected").length;
const states = (): BrowserLinkState[] =>
  server.sent.flatMap((event) =>
    event.name === "MAIN->CLIENT::browser-link" ? [event.payload] : [],
  );
const search = async () =>
  await link.send({ url: SEARCH, method: "POST", body: '{"query":{}}' });

beforeEach(async () => {
  port = await freePort();
  server = new FakeServer();
  logger = new Logger(new FakeServer());
  link = new BrowserLink(server, logger, port);
  link.update(true);
});

afterEach(() => {
  link.update(false);
  vi.useRealTimers();
});

describe("who can connect", () => {
  it.each([
    ["a website", { origin: "https://evil.example" }],
    ["another extension", { origin: `chrome-extension://${"a".repeat(32)}` }],
    ["a website with a similar name", { origin: `${FIREFOX}.example` }],
    ["a Firefox origin without an ID", { origin: "moz-extension://" }],
    ["a website named like Firefox's ID", { origin: `https://${FIREFOX_ID}` }],
    ["a program without an origin", {}],
  ])("is not %s", async (_name, headers) => {
    expect(await openSocket(port, headers, LINK_PATH)).toBe(403);
    const { status, headers: got } = await getHeaders(port, LINK_PATH, headers);
    expect([status, got["access-control-allow-origin"]]).toEqual([
      403,
      undefined,
    ]);
    expect(link.state).toEqual(NO_LINK);
  });

  it.each([
    ["Chrome", EXTENSION],
    [
      "Chrome from version 1.0.0",
      "chrome-extension://ogicfdehlhdchionbepebglopmhmebdi",
    ],
    ["Firefox", FIREFOX],
  ])(
    "is the extension in %s, which first asks whether the app runs",
    async (_browser, origin) => {
      const { status, headers } = await getHeaders(port, LINK_PATH, { origin });
      expect([status, headers["access-control-allow-origin"]]).toEqual([
        204,
        origin,
      ]);
      expect(await openSocket(port, { origin }, "/events")).toBe(403);
      expect(await openSocket(port, { origin }, LINK_PATH)).toBe(101);
    },
  );

  it("is nobody while the setting is off, and an open connection ends", async () => {
    const { socket } = await FakeExtension.connect();
    const closed = new Promise((resolve) => socket.on("close", resolve));
    link.update(false);
    await closed;
    expect(await openSocket(port, { origin: EXTENSION }, LINK_PATH)).toBe(0);
    link.update(true);
    await FakeExtension.connect();
    expect(link.state.isConnected).toBe(true);
  });
});

describe("a request", () => {
  it("goes to the browser as it is, and brings back what the page may see", async () => {
    const extension = await FakeExtension.connect();
    extension.answer = ({ id }) => ({
      id,
      status: 429,
      headers: {
        ...SIGNED_IN,
        "retry-after": "60",
        "content-type": "application/json",
        "set-cookie": "POESESSID=secret",
        "x-rate-limit-policy": 5,
      },
      body: '{"error":{}}',
    });
    expect(await search()).toEqual({
      id: 1,
      status: 429,
      headers: {
        ...SIGNED_IN,
        "retry-after": "60",
        "content-type": "application/json",
      },
      body: '{"error":{}}',
    });
    expect(extension.requests).toEqual([
      { id: 1, url: SEARCH, method: "POST", body: '{"query":{}}' },
    ]);
  });

  it("is not sent without a browser", async () => {
    expect(await search()).toBeNull();
  });

  it("gets its own answer when two are open", async () => {
    const extension = await FakeExtension.connect();
    extension.answer = () => undefined;
    const [first, second] = [search(), search()];
    await vi.waitFor(() => {
      expect(extension.requests).toHaveLength(2);
    });
    for (const id of [2, 1]) {
      const reply = { id, status: 200, headers: {}, body: `for ${id}` };
      extension.socket.send(JSON.stringify(reply));
    }
    expect(await first).toMatchObject({ body: "for 1" });
    expect(await second).toMatchObject({ body: "for 2" });
  });

  it("fails when the browser closes before the answer, and is not sent again", async () => {
    const [closing, other] = [
      await FakeExtension.connect(),
      await FakeExtension.connect(),
    ];
    closing.answer = () => {
      closing.socket.terminate();
      return undefined;
    };
    expect(await search()).toEqual({
      id: 1,
      error: "the browser closed the connection",
    });
    expect(other.requests).toEqual([]);
  });

  it.each([
    ["text that is not JSON", "no JSON"],
    ["no ID", { status: 200, headers: {}, body: "" }],
    ["a status that is no number", { status: "200", headers: {}, body: "" }],
    ["a status that no answer has", { status: 99, headers: {}, body: "" }],
    ["no body", { status: 200, headers: {} }],
  ])("ends after 30 seconds when the answer has %s", async (_name, wrong) => {
    const extension = await FakeExtension.connect();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    extension.answer = ({ id }) =>
      typeof wrong === "string" || _name === "no ID" ? wrong : { id, ...wrong };
    const reply = search();
    // The sockets answer in a few turns of the event loop, which the fake timers leave as it is
    for (let turn = 0; turn < 200; turn++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    expect(extension.requests).toHaveLength(1);
    vi.advanceTimersByTime(30_000);
    expect(await reply).toEqual({
      id: 1,
      error: "the browser sent no answer in 30 seconds",
    });
  });
});

describe("the state", () => {
  it("tells the pages about the connection and the sign-in, each once", async () => {
    const extension = await FakeExtension.connect();
    const connected = { ...NO_LINK, isConnected: true };
    expect(link.state).toEqual(connected);
    await search();
    await search();
    extension.answer = ({ id }) => ({
      id,
      status: 200,
      headers: SIGNED_OUT,
      body: "",
    });
    await search();
    extension.socket.close();
    await vi.waitFor(() => {
      expect(link.state).toEqual(NO_LINK);
    });
    expect(states()).toEqual([
      connected,
      { ...connected, isSignedIn: true },
      { ...connected, isSignedIn: false },
      NO_LINK,
    ]);
  });

  it("cuts an error of the browser to one short line", async () => {
    const extension = await FakeExtension.connect();
    extension.answer = ({ id }) => ({
      id,
      error: `TypeError: failed\n[12:00:00] info second ${"x".repeat(1_000_000)}`,
    });
    const reply = await search();
    expect(reply).toEqual({
      id: 1,
      error: `TypeError: failed [12:00:00] info second ${"x".repeat(259)}...`,
    });
  });

  it("passes on no header that is longer than any of the trade site, and logs the limits as one line", async () => {
    const extension = await FakeExtension.connect();
    extension.answer = ({ id }) => ({
      id,
      status: 200,
      headers: {
        "x-rate-limit-rules": "Account",
        "x-rate-limit-account": "3:5:60\n[12:00:00] info second",
        "x-rate-limit-ip": "9".repeat(1001),
      },
      body: "{}",
    });
    const reply = await search();
    expect(reply && "headers" in reply && Object.keys(reply.headers)).toEqual([
      "x-rate-limit-rules",
      "x-rate-limit-account",
    ]);
    expect(lines("second")).toEqual([
      expect.stringContaining(
        "which allows Ip ?, Account 3:5:60 [12:00:00] info second",
      ),
    ]);
  });

  it("logs the limits that the sign-in brings, and nothing of the search", async () => {
    await FakeExtension.connect();
    await search();
    expect(lines("signed in")).toEqual([
      expect.stringContaining(
        "info [BrowserLink] The browser is signed in to the trade site, which allows Ip 8:10:60,15:60:120,60:300:1800, Account 3:5:60",
      ),
    ]);
    expect(logger.history).not.toContain("query");
  });

  it("tells the pages and the log about a sign-in of the app itself, each once", async () => {
    link.noteAppSignIn({ "x-rate-limit-rules": "Ip", "x-rate-limit-ip": "1" });
    expect(states()).toEqual([]);
    await FakeExtension.connect();
    for (let count = 0; count < 2; count++) {
      link.noteAppSignIn({
        "x-rate-limit-rules": ["Account,Ip"],
        "x-rate-limit-account": ["3:5:60"],
        "x-rate-limit-ip": ["8:10:60,15:60:120,60:300:1800"],
      });
      link.noteAppSignIn({}); // As the site answers while it is down
    }
    expect(states()).toEqual([
      { ...NO_LINK, isConnected: true },
      { ...NO_LINK, isConnected: true, isAppSignedIn: true },
    ]);
    link.noteAppSignIn(SIGNED_OUT);
    expect(link.state.isAppSignedIn).toBe(false);
    expect(lines("Kalandra itself")).toEqual([
      expect.stringContaining(
        "info [BrowserLink] Kalandra itself is not signed in to the trade site. The site allows it Ip 1, Account none",
      ),
      expect.stringContaining(
        "info [BrowserLink] Kalandra itself is signed in to the trade site, so it does not use the browser. The site allows it Ip 8:10:60,15:60:120,60:300:1800, Account 3:5:60",
      ),
      expect.stringContaining("Kalandra itself is not signed in"),
    ]);
  });

  it("does not change with an answer that has no limits, which is logged", async () => {
    const extension = await FakeExtension.connect();
    await search();
    extension.answer = ({ id }) => ({ id, status: 503, body: "" });
    expect(await search()).toMatchObject({ status: 503, headers: {} });
    expect(lines("without its limits")).toEqual([
      expect.stringContaining(
        "warn [BrowserLink] The trade site answered the browser with 503 and without its limits",
      ),
    ]);
    expect(link.state.isSignedIn).toBe(true);
  });

  it("prefers the browser that is signed in", async () => {
    const [first, second] = [
      await FakeExtension.connect(),
      await FakeExtension.connect(),
    ];
    first.answer = ({ id }) => ({
      id,
      status: 200,
      headers: SIGNED_OUT,
      body: "",
    });
    for (let count = 0; count < 3; count++) await search();
    expect([first.requests.length, second.requests.length]).toEqual([1, 2]);
    expect(link.state.isSignedIn).toBe(true);
    const third = await FakeExtension.connect();
    await search();
    expect([second.requests.length, third.requests.length]).toEqual([3, 0]);
  });
});

it("logs a port that another program has, and tries again with the next settings", async () => {
  const second = new BrowserLink(new FakeServer(), logger, port);
  second.update(true);
  await vi.waitFor(() => {
    expect(lines("Cannot wait for the browser extension")).toHaveLength(1);
  });
  link.update(false);
  second.update(true);
  await FakeExtension.connect();
  expect(second.state.isConnected).toBe(true);
  second.update(false);
});
