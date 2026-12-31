import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NO_LINK } from "@ipc/browser-link";
import type { RequestSender } from "@ipc/request-sender";
import { setupTests } from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import type * as Check from "@/web/setup/check-sign-in";
import type { Host as HostType } from "@/web/background/IPC";

let Host: typeof HostType;
let checkSignIn: typeof Check.checkSignIn;
let sent: Array<[string, RequestSender | undefined]>;
/** The senders whose requests are signed in. */
let signedIn: RequestSender[];
/** The answer of the trade site in place of its usual one. */
let otherAnswer: (() => Response) | null;

/** Answers as the trade site does, and tells the page about the browser's sign-in as main does. */
async function proxy(
  url: string,
  _init?: RequestInit,
  sender: RequestSender = "main",
): Promise<Response> {
  sent.push([url, sender]);
  if (otherAnswer) return otherAnswer();
  const isSignedIn = signedIn.includes(sender);
  Host.browserLink.value = {
    ...Host.browserLink.value,
    ...(sender === "browser" ? { isSignedIn } : { isAppSignedIn: isSignedIn }),
  };
  const headers = {
    "x-rate-limit-rules": isSignedIn ? "Account,Ip" : "Ip",
    "x-rate-limit-ip": "8:10:60,60:300:1800",
    "x-rate-limit-ip-state": "1:10:0,1:300:0",
  };
  return Response.json({}, { headers });
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  setupTests();
  [sent, signedIn, otherAnswer] = [[], [], null];
  ({ Host } = await import("@/web/background/IPC"));
  vi.mocked(Host.proxy).mockImplementation(proxy);
  Host.browserLink.value = { ...NO_LINK, isConnected: true };
  ({ checkSignIn } = await import("@/web/setup/check-sign-in"));
});

afterEach(() => {
  vi.useRealTimers();
});

const check = async () => {
  const result = checkSignIn("My League (PL12345)");
  result.catch(() => undefined); // The test reads it after the timers ran
  await vi.advanceTimersByTimeAsync(20_000);
  return await result;
};
const senders = () => sent.map(([, sender]) => sender);

it("finds the sign-in of the browser with the second search", async () => {
  signedIn = ["browser"];
  expect(await check()).toBe(true);
  expect(senders()).toEqual(["main", "browser"]);
  expect(sent[0][0]).toMatch(/\/search\/My%20League%20\(PL12345\)$/);
});

it("finds the sign-in of the built-in browser with one search", async () => {
  signedIn = ["main"];
  expect(await check()).toBe(true);
  expect(senders()).toEqual(["main"]);
});

it("sends one search when no browser is connected", async () => {
  Host.browserLink.value = NO_LINK;
  expect(await check()).toBe(false);
  expect(senders()).toEqual(["main"]);
});

it("sends one search to a trade site that the extension does not work with", async () => {
  AppConfig().newTradeSite = true;
  expect(await check()).toBe(false);
  expect(senders()).toEqual(["main"]);
});

it("finds a sign-in of the browser right after a check without one", async () => {
  expect(await check()).toBe(false);
  signedIn = ["browser"];
  sent = [];
  expect(await check()).toBe(true);
  expect(senders()).toEqual(["browser"]);
});

it("finds a sign-in of the built-in browser right after a check without one", async () => {
  expect(await check()).toBe(false);
  signedIn = ["main"];
  sent = [];
  expect(await check()).toBe(true);
  expect(senders()).toEqual(["browser", "main"]);
});

it("counts a site that asks for a sign-in as not signed in", async () => {
  otherAnswer = () =>
    Response.json({ error: { code: 8, message: "x" } }, { status: 401 });
  expect(await check()).toBe(false);
  expect(senders()).toEqual(["main", "browser", "main"]);
});

it("sends nothing while the site allows no search for longer than a few seconds", async () => {
  otherAnswer = () =>
    Response.json({}, { status: 429, headers: { "retry-after": "60" } });
  await check().catch(() => undefined);
  sent = [];
  await expect(check()).rejects.toThrow(/^Retry after \d+ seconds$/);
  expect(sent).toEqual([]);
});

it("fails with the site's reason when the site does not search", async () => {
  otherAnswer = () =>
    Response.json({ error: { message: "Down" } }, { status: 503 });
  await expect(check()).rejects.toThrow("Down");
  expect(sent).toHaveLength(1);
});
