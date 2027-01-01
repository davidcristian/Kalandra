import { once } from "node:events";
import { connect } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AccountAction,
  type AccountState,
  SIGNED_OUT,
} from "../../ipc/account";
import { AccountLink } from "../src/account/AccountLink";
import type { KeyStore } from "../src/account/key-store";
import { Website, WebsiteError } from "../src/account/website";
import { Logger } from "../src/RemoteLogger";
import { FakeServer } from "./fake-server";
import { FakeWebsite } from "./fake-website";
import { get, getHeaders, sendMethod } from "./request";

vi.mock("electron", () => ({ net: {}, shell: {}, safeStorage: {}, app: {} }));

const SITE = "https://site.example";
const ACCOUNT = {
  number: 12345678,
  role: "Regular",
  mustAnswer: false,
  sharing: false,
};
const WAITING: AccountState = { status: "waiting" };
const SIGNED_IN: AccountState = { status: "signed-in", account: ACCOUNT };
const HOUR = 60 * 60_000;
const FAILED: AccountState = { status: "signed-out", failed: true };

let site: FakeWebsite;
let server: FakeServer;
let logger: Logger;
let stored: string | null;
let opened: string[];
let openBrowser: (url: string) => Promise<void>;
let link: AccountLink;

/** Stands in for the file with the key. */
const keys: Pick<KeyStore, "load" | "save" | "remove"> = {
  load: async () => await Promise.resolve(stored),
  save: async (key) => {
    stored = await Promise.resolve(key);
  },
  remove: async () => {
    stored = await Promise.resolve(null);
  },
};

function newLink(): AccountLink {
  return new AccountLink(
    server,
    logger,
    new Website(SITE, site.fetch),
    keys as KeyStore,
    async (url) => {
      await openBrowser(url);
    },
  );
}

const act = async (action: AccountAction) => {
  await server.emit("CLIENT->MAIN::account-action", { action });
};
const states = () =>
  server.sent.flatMap((event) =>
    event.name === "MAIN->CLIENT::account" ? [event.payload] : [],
  );
/** Clicks Sign in, and returns the page that opens in the browser. */
async function openedPage(): Promise<string> {
  const count = opened.length;
  await act("sign-in");
  await vi.waitFor(() => {
    expect(opened).toHaveLength(count + 1);
  });
  return opened[count];
}
/** Follows an address to the app as the browser does, and returns where it goes next. */
async function follow(address: string) {
  const { port, pathname, search } = new URL(address);
  const { status, headers } = await getHeaders(Number(port), pathname + search);
  return { status, location: headers.location };
}
async function signIn(): Promise<void> {
  await follow(site.confirm(await openedPage()));
}

beforeEach(() => {
  site = new FakeWebsite();
  server = new FakeServer();
  logger = new Logger(new FakeServer());
  [stored, opened] = [null, []];
  openBrowser = async (url) => {
    opened.push(url);
    await Promise.resolve();
  };
  link = newLink();
});

afterEach(async () => {
  await act("cancel");
  vi.useRealTimers();
});

describe("the sign-in", () => {
  it("opens the website, and gets the account from the browser's answer", async () => {
    const page = await openedPage();
    expect(page).toMatch(
      /^https:\/\/site\.example\/connect\?app=\d+\.[\w-]{43}\.[\w-]{43}$/,
    );
    expect(link.state).toEqual(WAITING);
    expect(await follow(site.confirm(page))).toEqual({
      status: 302,
      location: `${SITE}/connect/done`,
    });
    expect(states()).toEqual([WAITING, SIGNED_IN]);
    expect(site.keys.has(stored ?? "")).toBe(true);
    const { path, init } = site.requests[0];
    expect(path).toBe("/api/app/keys");
    expect(init).toMatchObject({ credentials: "omit", redirect: "error" });
  });

  it("asks for the account an hour after it, as after a start", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act("sign-in");
    for (let turn = 0; turn < 200 && opened.length === 0; turn++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    await follow(site.confirm(opened[0]));
    site.account = { ...ACCOUNT, sharing: true };
    await vi.advanceTimersByTimeAsync(HOUR - 1);
    expect(link.state).toEqual(SIGNED_IN);
    await vi.advanceTimersByTimeAsync(1);
    expect(link.state).toEqual({ status: "signed-in", account: site.account });
  });

  it("says that the account shares price checks when the website says so", async () => {
    site.account.sharing = true;
    await signIn();
    expect(link.state).toEqual({
      status: "signed-in",
      account: { ...ACCOUNT, sharing: true },
    });
  });

  it("shows the key and the code to no page and in no log line", async () => {
    await signIn();
    site.failure = 500;
    await act("sign-out");
    await vi.waitFor(() => {
      expect(logger.history).toContain("answered 500");
    });
    const shown = JSON.stringify(server.sent) + logger.history;
    expect(shown).not.toMatch(/key-|code-/);
  });

  it("ignores an answer that belongs to no sign-in of the app", async () => {
    const answer = site.confirm(await openedPage());
    const { origin, port, pathname, search } = new URL(answer);
    for (const wrong of [
      answer.replace(/state=.*/, "state=another"),
      answer.replace(/state=.*/, `state=${"a".repeat(43)}`),
      answer.replace(/state=.*/, `state=${"é".repeat(43)}`),
      answer.replace(/&state=.*/, ""),
      answer.replace(/code=[^&]*/, "code="),
      answer.replace("signed-in", "other"),
      `${origin}/`,
    ]) {
      expect((await follow(wrong)).status).toBe(404);
    }
    expect((await get(Number(port), "//")).status).toBe(404);
    const posted = await sendMethod(Number(port), "POST", pathname + search);
    expect(posted.status).toBe(404);
    expect(link.state).toEqual(WAITING);
    expect(site.requests).toEqual([]);
    expect((await follow(answer)).status).toBe(302);
    expect(link.state).toEqual(SIGNED_IN);
  });

  it("takes the answer only at its own address and port, and still waits after another one", async () => {
    const answer = site.confirm(await openedPage());
    const { port, pathname, search } = new URL(answer);
    for (const host of [
      `localhost:${port}`,
      `[::1]:${port}`,
      `site.example:${port}`,
      `127.0.0.1:${Number(port) - 1}`,
      "127.0.0.1",
    ]) {
      const reply = await get(Number(port), pathname + search, { host });
      expect([host, reply.status]).toEqual([host, 404]);
    }
    expect(link.state).toEqual(WAITING);
    expect(site.requests).toEqual([]);
    expect((await follow(answer)).status).toBe(302);
    expect(link.state).toEqual(SIGNED_IN);
  });

  it("waits no longer after the answer, so a code is used once", async () => {
    const answer = site.confirm(await openedPage());
    await follow(answer);
    await expect(follow(answer)).rejects.toThrow("ECONNREFUSED");
  });

  it("fails when the website does not accept the code", async () => {
    const answer = site.confirm(await openedPage());
    const { location } = await follow(answer.replace("code-1", "code-9"));
    expect(location).toBe(`${SITE}/connect/failed`);
    expect(states()).toEqual([WAITING, FAILED]);
    expect(stored).toBeNull();
    expect(logger.history).toContain(
      "error [Account] Cannot sign in: the website answered 400",
    );
    await signIn();
    expect(link.state).toEqual(SIGNED_IN);
  });

  it.each([
    '{"key":5}',
    '{"key":"x","account":{"number":"1"}}',
    "null",
    "<html>",
    '{"key":"","account":{"number":1,"role":"Regular","mustAnswer":false}}',
    '{"key":"two\\nlines","account":{"number":1,"role":"Regular","mustAnswer":false}}',
    '{"key":"with space","account":{"number":1,"role":"Regular","mustAnswer":false}}',
    '{"key":"x","account":{"number":1.5,"role":"Regular","mustAnswer":false}}',
    `{"key":"x","account":{"number":1,"role":"${"R".repeat(51)}","mustAnswer":false}}`,
  ])("fails when the website answers %s", async (body) => {
    site.body = body;
    await signIn();
    expect(link.state).toEqual(FAILED);
    expect(stored).toBeNull();
  });

  it("logs no part of an answer that is no JSON, which can be the key", async () => {
    site.body = "key-of-the-account";
    await signIn();
    expect(logger.history).toContain(
      "error [Account] Cannot sign in: the website's answer is not JSON",
    );
    expect(logger.history).not.toContain("key-of");
  });

  it("fails when no browser opens, and does not wait then", async () => {
    let page = "";
    openBrowser = async (url) => {
      page = url;
      await Promise.reject(new Error("no browser"));
    };
    await act("sign-in");
    await vi.waitFor(() => {
      expect(link.state).toEqual(FAILED);
    });
    expect(logger.history).toContain(
      "error [Account] Cannot open the website in the browser: no browser",
    );
    await expect(follow(site.confirm(page))).rejects.toThrow("ECONNREFUSED");
  });

  it("ends when the user cancels it, also while the website answers", async () => {
    const answer = site.confirm(await openedPage());
    await act("cancel");
    expect(link.state).toEqual(SIGNED_OUT);
    await expect(follow(answer)).rejects.toThrow("ECONNREFUSED");

    const late = site.confirm(await openedPage());
    let release = () => {};
    site.hold = new Promise((resolve) => {
      release = resolve;
    });
    const exchange = follow(late);
    await vi.waitFor(() => {
      expect(site.requests).toHaveLength(1);
    });
    await act("cancel");
    release();
    expect((await exchange).location).toBe(`${SITE}/connect/failed`);
    expect([link.state, stored, site.keys.size]).toEqual([SIGNED_OUT, null, 0]);
  });

  it("takes no answer that the browser finishes to send after the user cancelled", async () => {
    const address = new URL(site.confirm(await openedPage()));
    const socket = connect(Number(address.port), "127.0.0.1");
    await once(socket, "connect");
    let answer = "";
    socket.on("data", (part: Buffer) => {
      answer += part.toString();
    });
    const closed = once(socket, "close");
    socket.write(
      `GET ${address.pathname}${address.search} HTTP/1.1\r\nHost: ${address.host}\r\n`,
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    await act("cancel");

    socket.write("\r\n");
    await closed;

    expect(answer).toMatch(/^(?:HTTP\/1\.1 404 |$)/);
    expect(link.state).toEqual(SIGNED_OUT);
    expect(site.requests).toEqual([]);
    expect(stored).toBeNull();
  });

  it("ends after 10 minutes without an answer", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act("sign-in");
    for (let turn = 0; turn < 200 && opened.length === 0; turn++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    vi.advanceTimersByTime(10 * 60_000 - 1);
    expect(link.state).toEqual(WAITING);
    vi.advanceTimersByTime(1);
    expect(link.state).toEqual(FAILED);
    await expect(follow(site.confirm(opened[0]))).rejects.toThrow(
      "ECONNREFUSED",
    );
  });

  it("starts once", async () => {
    await openedPage();
    await act("sign-in");
    await someTurns();
    expect(opened).toHaveLength(1);
  });
});

async function someTurns(): Promise<void> {
  for (let turn = 0; turn < 20; turn++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

describe("a start with a stored key", () => {
  beforeEach(() => {
    stored = "key-0";
    site.keys.add("key-0");
  });

  it("shows the sign-in at once, and the role when the website answers", async () => {
    site.account = { ...ACCOUNT, role: "Plus", mustAnswer: true };
    await link.start();
    expect(states()).toEqual([
      { status: "signed-in", account: null },
      { status: "signed-in", account: site.account },
    ]);
  });

  it("ends the sign-in when the website ended the key", async () => {
    site.keys.clear();
    await link.start();
    expect([link.state, stored]).toEqual([SIGNED_OUT, null]);
    expect(logger.history).toContain("The website ended the sign-in");
  });

  it("keeps the sign-in while the website does not answer, and asks again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    for (const failure of [new Error("net::ERR_FAILED"), 502, 403]) {
      site.failure = failure;
      await (site.requests.length === 0
        ? link.start()
        : vi.advanceTimersByTimeAsync(5 * 60_000));
      expect(link.state).toEqual({ status: "signed-in", account: null });
    }
    expect(stored).toBe("key-0");
    site.failure = null;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(link.state).toEqual(SIGNED_IN);
    await vi.advanceTimersByTimeAsync(HOUR - 1);
    expect(site.requests).toHaveLength(4);
  });

  it("sees what the user changed on the website after an hour, and then once an hour", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await link.start();
    site.account = { ...ACCOUNT, sharing: true };
    await vi.advanceTimersByTimeAsync(HOUR - 1);
    expect(link.state).toEqual(SIGNED_IN);
    await vi.advanceTimersByTimeAsync(1);
    expect(link.state).toEqual({ status: "signed-in", account: site.account });
    await vi.advanceTimersByTimeAsync(3 * HOUR);
    expect(site.requests).toHaveLength(5);
  });

  it("has one check that waits, also when one of two at the same time failed", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await link.start();
    const second = Promise.withResolvers<void>();
    await act("refresh");
    site.hold = second.promise;
    await act("refresh");
    await vi.advanceTimersByTimeAsync(0);
    site.failure = 502;
    second.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(site.requests).toHaveLength(3);
    site.failure = null;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(site.requests).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(HOUR - 1);
    expect(site.requests).toHaveLength(4);
  });

  it("does not check in the middle of another check", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await link.start();
    await vi.advanceTimersByTimeAsync(HOUR - 1);
    const answer = Promise.withResolvers<void>();
    site.hold = answer.promise;
    await act("refresh");
    await vi.advanceTimersByTimeAsync(1);
    expect(site.requests).toHaveLength(2);
    answer.resolve();
  });

  it("asks no more after the user signed out", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    site.failure = 502;
    await link.start();
    site.failure = null;
    await act("sign-out");
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(site.requests.map(({ method }) => method)).toEqual([
      "GET",
      "DELETE",
    ]);
    expect(link.state).toEqual(SIGNED_OUT);
  });

  it.each([null, 502])(
    "asks no more after a sign-out during a check that ends with %s",
    async (failure) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      await link.start();
      const answer = Promise.withResolvers<void>();
      site.hold = answer.promise;
      await act("refresh");
      await act("sign-out");
      site.failure = failure;
      answer.resolve();
      await vi.advanceTimersByTimeAsync(2 * HOUR);
      expect(site.requests.map(({ method }) => method)).toEqual([
        "GET",
        "GET",
        "DELETE",
      ]);
      expect(link.state).toEqual(SIGNED_OUT);
    },
  );

  it("does nothing without a key", async () => {
    stored = null;
    await link.start();
    expect([states(), site.requests]).toEqual([[], []]);
  });
});

describe("a request with the key", () => {
  const CLOSED = { ...ACCOUNT, mustAnswer: true };
  const refused = (status: number) => async () =>
    await Promise.reject(new WebsiteError(status));
  const asked = () =>
    site.requests.filter(({ path }) => path === "/api/app/account").length;

  beforeEach(() => {
    stored = "key-0";
    site.keys.add("key-0");
  });

  it("gets the website and the key, and runs only with a sign-in", async () => {
    const work = async (website: Website, key: string) =>
      await Promise.resolve(`${website.url} ${key}`);
    expect(await link.request(work)).toBeNull();
    await link.start();
    expect(await link.request(work)).toBe(`${SITE} key-0`);
    expect(asked()).toBe(1);
  });

  it("ends the sign-in when the website does not know the key", async () => {
    await link.start();
    site.keys.clear();
    await expect(link.request(refused(401))).rejects.toThrow("answered 401");
    await vi.waitFor(() => {
      expect(link.state).toEqual(SIGNED_OUT);
    });
  });

  it("asks for the account once when the website refuses it, and again when it no longer does", async () => {
    await link.start();
    site.account = CLOSED;
    for (let time = 0; time < 3; time++) {
      await expect(link.request(refused(403))).rejects.toThrow("answered 403");
      await someTurns();
    }
    expect(asked()).toBe(2);
    expect(link.state).toEqual({ status: "signed-in", account: CLOSED });
    site.account = ACCOUNT;
    await link.request(async () => {
      await Promise.resolve();
    });
    await vi.waitFor(() => {
      expect(link.state).toEqual(SIGNED_IN);
    });
  });

  it("changes nothing after another failure", async () => {
    await link.start();
    await expect(link.request(refused(502))).rejects.toThrow("answered 502");
    await someTurns();
    expect([asked(), link.state]).toEqual([1, SIGNED_IN]);
  });
});

it("opens the account page on the website, and asks for the account again", async () => {
  await act("refresh");
  expect(site.requests).toEqual([]);
  await signIn();
  await act("open-website");
  expect(opened.at(-1)).toBe(`${SITE}/account`);
  site.account = { ...ACCOUNT, role: "Plus" };
  await act("refresh");
  await vi.waitFor(() => {
    expect(link.state).toEqual({ status: "signed-in", account: site.account });
  });
  openBrowser = async () => {
    await Promise.reject(new Error("no browser"));
  };
  await act("open-website");
  await vi.waitFor(() => {
    expect(logger.history).toContain("Cannot open the website in the browser");
  });
});

it("signs out here and on the website, also when the website does not answer", async () => {
  await signIn();
  await act("sign-out");
  await vi.waitFor(() => {
    expect(site.keys.size).toBe(0);
  });
  expect([link.state, stored]).toEqual([SIGNED_OUT, null]);
  await act("sign-out");
  await signIn();
  site.failure = new Error("net::ERR_FAILED");
  await act("sign-out");
  await vi.waitFor(() => {
    expect(logger.history).toContain(
      "error [Account] Cannot disconnect the app on the website: net::ERR_FAILED",
    );
  });
  expect([link.state, stored]).toEqual([SIGNED_OUT, null]);
});
