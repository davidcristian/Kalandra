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
import { ACCOUNT_HEADER } from "../../ipc/account";
import type { PriceSample } from "../../ipc/price-sample";
import {
  DAYS_ROUTE,
  PRICE_SHARING_ROUTE,
  type PriceSharing,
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

/** The path that agrees to the website's text. */
const AGREE = `${PRICE_SHARING_ROUTE}?version=1798653600000`;
const AGREE_TO_DAYS = `${DAYS_ROUTE}?version=1798653700000`;
const FROM_PAGE: Record<string, string> = { [ACCOUNT_HEADER]: "1" };
const send = async (
  method: string,
  path = PRICE_SHARING_ROUTE,
  headers = FROM_PAGE,
) => await fetch(`http://127.0.0.1:${port}${path}`, { method, headers });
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
      agreement: { version: 1798653600000, text: "I agree (de)" },
      days: {
        isOn: false,
        agreement: { version: 1798653700000, text: "Count them" },
        shared: 0,
      },
      privacyPolicy: "https://site.example/privacy",
    });
    expect(await status("PUT", AGREE)).toBe(200);
    expect(isSharing()).toBe(true);
    expect(await view()).toMatchObject({ isOn: true });
    await finish();
    expect(site.shared).toEqual([SAMPLE]);
    expect(await status("DELETE")).toBe(200);
    expect(isSharing()).toBe(false);
  });

  it.each([
    "",
    "?version=",
    "?version=abc",
    "?version=1.5",
    "?version=-5",
    "?version=0x10",
    "?version=1234567890123456",
  ])(
    "answers a yes with %j with a 400, and tells the website nothing",
    async (query) => {
      await link.start();
      site.requests.length = 0;
      for (const route of [PRICE_SHARING_ROUTE, DAYS_ROUTE]) {
        expect(await status("PUT", `${route}${query}`)).toBe(400);
      }
      expect(site.requests).toEqual([]);
      expect(isSharing()).toBe(false);
    },
  );

  it.each([
    "",
    "?language=",
    "?language=x",
    `?language=${"e".repeat(21)}`,
    "?language=en%0Ax",
    "?language=de%26a%3Db",
  ])(
    "asks for the English text when the page names the language with %j",
    async (query) => {
      await link.start();
      const response = await send("GET", `${PRICE_SHARING_ROUTE}${query}`);
      const { agreement } = (await response.json()) as PriceSharing;
      expect(agreement.text).toBe("I agree (en)");
    },
  );

  it("asks for the text in the language of the page", async () => {
    await link.start();
    expect((await view())?.agreement.text).toBe("I agree (de)");
    const response = await send(
      "GET",
      `${PRICE_SHARING_ROUTE}?language=cmn-Hant`,
    );
    const { agreement } = (await response.json()) as PriceSharing;
    expect(agreement.text).toBe("I agree (cmn-Hant)");
  });

  it("says that the text is another one now", async () => {
    await link.start();
    expect(
      await status("PUT", `${PRICE_SHARING_ROUTE}?version=1798653599999`),
    ).toBe(409);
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
      '{"isOn":true,"agreement":{}}',
      '{"isOn":true,"agreement":{"version":1.5,"text":"x"}}',
      `{"isOn":true,"agreement":{"version":5,"text":"${"x".repeat(20_001)}"}}`,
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
    expect(await status("PUT", AGREE)).toBe(200);
    expect(site.requests).toEqual([]);
  });

  it("answers no other method", async () => {
    expect(await status("POST")).toBe(405);
    expect(await status("GET", DAYS_ROUTE)).toBe(405);
  });

  it("answers no request without the header of the page, as an image on another site sends it", async () => {
    await link.start();
    site.requests.length = 0;
    const path = `${PRICE_SHARING_ROUTE}?language=de`;

    expect(await status("GET", path, {})).toBe(403);
    expect(await status("PUT", AGREE, {})).toBe(403);
    expect(await status("DELETE", PRICE_SHARING_ROUTE, {})).toBe(403);
    expect(await status("PUT", AGREE_TO_DAYS, {})).toBe(403);
    expect(await status("DELETE", DAYS_ROUTE, {})).toBe(403);

    expect(site.requests).toEqual([]);
    expect(await status("GET", path)).toBe(200);
  });
});

describe("the count of the days", () => {
  it.each([true, false])(
    "starts after a yes to its own text and stops without one, while the sharing is %s",
    async (isOn) => {
      site.account.sharing = isOn;
      await link.start();
      expect(await status("PUT", AGREE_TO_DAYS)).toBe(200);
      expect(await view()).toMatchObject({ isOn, days: { isOn: true } });
      expect(await status("DELETE", DAYS_ROUTE)).toBe(200);
      expect(await view()).toMatchObject({ isOn, days: { isOn: false } });
    },
  );

  it("stays on while the user pauses the sharing, and sends no price check by itself", async () => {
    await link.start();
    expect(await status("PUT", AGREE)).toBe(200);
    expect(await status("PUT", AGREE_TO_DAYS)).toBe(200);
    expect(await status("DELETE")).toBe(200);
    expect(await view()).toMatchObject({ isOn: false, days: { isOn: true } });
    await finish();
    expect(sentChecks()).toEqual([]);
    expect(await status("PUT", AGREE)).toBe(200);
    expect(await view()).toMatchObject({ isOn: true, days: { isOn: true } });
  });

  it("gets the website's own status when it refuses", async () => {
    site.account.mustAnswer = true;
    await link.start();
    expect(await status("PUT", AGREE_TO_DAYS)).toBe(403);
    site.account.mustAnswer = false;
    expect(await status("PUT", `${DAYS_ROUTE}?version=1798653600000`)).toBe(
      409,
    );
    expect(await view()).toMatchObject({ days: { isOn: false } });
  });

  it.each([0, 1, 95])(
    "says that the user shared on %i days",
    async (shared) => {
      Object.assign(site.days as object, { isOn: true, shared });
      await link.start();
      expect(await view()).toMatchObject({ days: { isOn: true, shared } });
    },
  );

  it.each([30, null])(
    "is the same when the website also sends %s as the next role",
    async (next) => {
      Object.assign(site.days as object, { isOn: true, shared: 12, next });
      await link.start();
      expect((await view())?.days).toEqual({
        isOn: true,
        agreement: { version: 1798653700000, text: "Count them" },
        shared: 12,
      });
    },
  );

  it.each([
    null,
    "12",
    {},
    { isOn: 1 },
    { shared: -1 },
    { shared: 1.5 },
    { shared: "12" },
    { agreement: null },
    { agreement: { version: "1", text: "x" } },
    { agreement: { version: 1, text: "x".repeat(20_001) } },
  ])(
    "is left out when the website sends %j, and the sharing works without it",
    async (sent) => {
      const isPart =
        typeof sent === "object" && sent && Object.keys(sent).length;
      site.days = isPart ? { ...(site.days as object), ...sent } : sent;
      site.account.sharing = true;
      await link.start();
      expect(await view()).toMatchObject({ isOn: true, days: null });
    },
  );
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
