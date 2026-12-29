import { EventEmitter } from "events";
import { readFileSync } from "fs";
import { createServer, type IncomingMessage, type ServerResponse } from "http";
import type { AddressInfo } from "net";
import path from "path";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { PriceSample } from "../../ipc/price-sample";
import {
  PRICE_SHARING_ROUTE,
  type PriceSharing,
  SHARED_PRICE_CHECKS_ROUTE,
} from "../../ipc/price-sharing";
import { AccountLink } from "../src/account/AccountLink";
import type { KeyStore } from "../src/account/key-store";
import {
  addPriceSharingRoutes,
  sendPriceChecks,
} from "../src/account/price-sharing";
import { Website } from "../src/account/website";
import { Logger } from "../src/RemoteLogger";
import type { HttpRoutes } from "../src/server";
import { FakeServer } from "./fake-server";
import { FakeWebsite } from "./fake-website";

vi.mock("electron", () => ({ net: {}, shell: {}, safeStorage: {}, app: {} }));

/** What the setting shows as an example, which the page's own code made. */
const SAMPLE: PriceSample = JSON.parse(
  readFileSync(
    path.join(
      __dirname,
      "../../renderer/src/web/price-check/sharing/example.json",
    ),
    "utf8",
  ),
);
/** Stands in for the file with the key. */
const keys: Pick<KeyStore, "load" | "save" | "remove"> = {
  load: async () => await Promise.resolve("key-0"),
  save: async () => {},
  remove: async () => {},
};
let routes: HttpRoutes;
const http = createServer((req, res) => routes.emit("request", req, res));
let port = 0;
let site: FakeWebsite;
let events: FakeServer;
let logger: Logger;
let link: AccountLink;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    http.listen(0, "127.0.0.1", resolve);
  });
  port = (http.address() as AddressInfo).port;
});
afterAll(() => {
  http.close();
});
beforeEach(async () => {
  site = new FakeWebsite();
  site.keys.add("key-0");
  events = new FakeServer();
  logger = new Logger(new FakeServer());
  link = new AccountLink(
    events,
    logger,
    new Website("https://site.example", site.fetch),
    keys as KeyStore,
  );
  routes = new EventEmitter<{ request: [IncomingMessage, ServerResponse] }>();
  addPriceSharingRoutes(routes, link, logger);
  sendPriceChecks(events, link, logger);
});
afterEach(() => {
  vi.useRealTimers();
});

const send = async (method: string, path = PRICE_SHARING_ROUTE) =>
  await fetch(`http://127.0.0.1:${port}${path}`, { method });
const status = async (...request: Parameters<typeof send>) =>
  (await send(...request)).status;
const view = async () =>
  (await (
    await send("GET", `${PRICE_SHARING_ROUTE}?language=de`)
  ).json()) as PriceSharing | null;
/** Finishes a price check, and waits until everything that follows from it is done. */
async function finish(sample = SAMPLE) {
  await events.emit("CLIENT->MAIN::price-sample", sample);
  await new Promise((resolve) => setTimeout(resolve, 5));
}
const sentChecks = () =>
  site.requests.filter(({ path }) => path === "/api/app/price-checks");
const isSharing = () =>
  link.state.status === "signed-in" && link.state.account?.sharing;

describe("the setting", () => {
  it("shows the text of the website, and shares after a yes to it", async () => {
    await link.start();
    expect(await view()).toEqual({
      isOn: false,
      blocked: null,
      stored: 0,
      agreement: { version: 5, text: "I agree (de)" },
      privacyPolicy: "https://site.example/privacy",
    });
    expect(await status("PUT", `${PRICE_SHARING_ROUTE}?version=5`)).toBe(200);
    expect(isSharing()).toBe(true);
    await finish();
    expect(await view()).toMatchObject({ isOn: true, stored: 1 });
    expect(await status("DELETE", SHARED_PRICE_CHECKS_ROUTE)).toBe(200);
    expect(await view()).toMatchObject({ isOn: true, stored: 0 });
    expect(await status("DELETE")).toBe(200);
    expect(isSharing()).toBe(false);
  });

  it("says that the text is another one now", async () => {
    await link.start();
    expect(await status("PUT", `${PRICE_SHARING_ROUTE}?version=4`)).toBe(409);
    expect(isSharing()).toBe(false);
  });

  it("gets an error while the website does not answer, or answers something else", async () => {
    await link.start();
    site.failure = new Error("net::ERR_FAILED");
    expect(await status("GET")).toBe(502);
    site.failure = 503;
    expect(await status("GET")).toBe(503);
    site.failure = null;
    for (const body of [
      "null",
      "{}",
      '{"isOn":true,"stored":1,"agreement":{}}',
    ]) {
      site.body = body;
      expect(await status("GET")).toBe(502);
    }
    expect(logger.history).toContain(
      "warn [Price sharing] The website did not help: net::ERR_FAILED",
    );
  });

  it("asks the website for nothing without a sign-in", async () => {
    expect(await view()).toBeNull();
    expect(await status("PUT", `${PRICE_SHARING_ROUTE}?version=5`)).toBe(200);
    expect(site.requests).toEqual([]);
  });

  it("has no other route", async () => {
    expect(await status("POST")).toBe(405);
    expect(await status("GET", SHARED_PRICE_CHECKS_ROUTE)).toBe(405);
  });
});

describe("a finished price check", () => {
  it("goes to the website as the page made it", async () => {
    site.account.sharing = true;
    await link.start();
    await finish();
    expect(site.shared).toEqual([SAMPLE]);
    expect(sentChecks()[0].init).toMatchObject({ credentials: "omit" });
  });

  it("is not sent without a sign-in, before the website answers or without a yes", async () => {
    await finish();
    await link.start();
    await finish();
    site.account = { ...site.account, sharing: true };
    site.failure = 500;
    await link.start();
    await finish();
    expect(sentChecks()).toEqual([]);
  });

  it("is the last one after the user stopped the sharing on the website", async () => {
    site.account.sharing = true;
    await link.start();
    site.account = { ...site.account, sharing: false };
    await finish();
    await vi.waitFor(() => {
      expect(isSharing()).toBe(false);
    });
    await finish();
    expect(sentChecks()).toHaveLength(1);
  });

  it.each([429, 503, 507, new Error("net::ERR_FAILED")])(
    "is not sent for 10 minutes after %s",
    async (failure) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      site.account.sharing = true;
      await link.start();
      site.failure = failure;
      await finish();
      site.failure = null;
      await finish();
      vi.setSystemTime(Date.now() + 10 * 60_000 - 1);
      await finish();
      expect(sentChecks()).toHaveLength(1);
      vi.setSystemTime(Date.now() + 1);
      await finish();
      expect(site.shared).toEqual([SAMPLE]);
      expect(logger.history).toContain(
        "warn [Price sharing] Cannot send a price check",
      );
      expect(logger.history).not.toContain(SAMPLE.id);
      expect(logger.history).not.toContain("key-0");
    },
  );

  it("does not stop the next one when the website refuses only this one", async () => {
    site.account.sharing = true;
    await link.start();
    site.failure = 400;
    await finish();
    site.failure = null;
    await finish();
    expect(site.shared).toEqual([SAMPLE]);
  });
});
