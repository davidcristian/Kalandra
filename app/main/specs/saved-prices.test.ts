import { EventEmitter } from "events";
import { createServer, type IncomingMessage, type ServerResponse } from "http";
import type { AddressInfo } from "net";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ACCOUNT_HEADER } from "../../ipc/account";
import {
  type PriceToSave,
  SAVED_PRICES_ROUTE,
  type SavedPrice,
  type SavedPricesAnswer,
  type SavedPricesQuestion,
} from "../../ipc/saved-prices";
import { AccountLink } from "../src/account/AccountLink";
import type { KeyStore } from "../src/account/key-store";
import {
  addSavedPriceRoutes,
  codeOf,
  MOST_ITEMS,
} from "../src/account/saved-prices";
import { Website } from "../src/account/website";
import { Logger } from "../src/RemoteLogger";
import type { HttpRoutes } from "../src/server";
import { FakeServer } from "./fake-server";
import { FakeWebsite } from "./fake-website";

vi.mock("electron", () => ({ net: {}, shell: {}, safeStorage: {}, app: {} }));

const BOW: SavedPrice = {
  kind: "estimate",
  value: 12,
  low: 9,
  high: 15,
  reliability: "medium",
};
const UNIQUE: SavedPrice = {
  kind: "estimate",
  value: 0.5,
  low: 0.5,
  high: 0.5,
  atLeast: true,
};
const ITEM = '["Standard","Rarity: Rare\\nDoom Arch"]';
const FROM_PAGE: Record<string, string> = { [ACCOUNT_HEADER]: "1" };

/** Stands in for the file with the key. */
const keys: Pick<KeyStore, "load" | "save" | "remove"> = {
  load: async () => await Promise.resolve("key-0"),
  save: async () => {},
  remove: async () => {},
};
let routes: HttpRoutes;
const server = createServer((req, res) => routes.emit("request", req, res));
let port = 0;
let site: FakeWebsite;
let logger: Logger;
let link: AccountLink;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  server.close();
});
beforeEach(async () => {
  site = new FakeWebsite();
  site.keys.add("key-0");
  logger = new Logger(new FakeServer());
  link = new AccountLink(
    new FakeServer(),
    logger,
    new Website("https://site.example", site.fetch),
    keys as KeyStore,
  );
  await link.start();
  site.requests.length = 0;
  routes = new EventEmitter<{ request: [IncomingMessage, ServerResponse] }>();
  addSavedPriceRoutes(routes, link, logger);
});

const send = async (method: string, body?: string, headers = FROM_PAGE) =>
  await fetch(`http://127.0.0.1:${port}${SAVED_PRICES_ROUTE}`, {
    method,
    headers,
    body,
  });
const save = async (price: PriceToSave) =>
  (await send("PUT", JSON.stringify(price))).status;
async function find(items: string[], hours = 6) {
  const question: SavedPricesQuestion = { items, hours };
  const response = await send("POST", JSON.stringify(question));
  return response.ok
    ? ((await response.json()) as SavedPricesAnswer).prices
    : response.status;
}
const bodies = () =>
  site.requests.map(({ init }) => JSON.parse(init.body as string));

it("names an item with the code that the website makes from its text", () => {
  // The website's own test has the same text and code
  expect(codeOf('["Standard","Doom Arch"]')).toBe(
    "VJ8DcTzwrqI-yb_XKVfahITkYHf31Uzd7R521wY0Loo",
  );
});

describe("the prices of the account", () => {
  it("come back for each item, and the website gets only codes", async () => {
    expect(await save({ item: ITEM, price: BOW })).toBe(204);
    expect(await save({ item: "gem", price: { kind: "too-few" } })).toBe(204);
    expect(await save({ item: "unique", price: UNIQUE })).toBe(204);
    expect(await find(["unique", "new", ITEM, "gem", ITEM])).toEqual([
      UNIQUE,
      null,
      BOW,
      { kind: "too-few" },
      BOW,
    ]);
    expect(JSON.stringify(bodies())).not.toMatch(/Doom Arch|Standard/);
    expect(bodies().at(-1)).toEqual({
      codes: ["unique", "new", ITEM, "gem"].map(codeOf),
      hours: 6,
    });
    expect(site.requests[0].init).toMatchObject({ credentials: "omit" });
  });

  it("are asked for in parts that the website takes", async () => {
    const items = Array.from({ length: 450 }, (_, index) => `item ${index}`);
    site.prices.set(codeOf("item 449"), BOW);
    const prices = await find(items);
    expect(prices).toHaveLength(450);
    expect((prices as unknown[]).at(-1)).toEqual(BOW);
    expect(bodies().map(({ codes }) => codes.length)).toEqual([200, 200, 50]);
  });

  it("leave out what is no price", async () => {
    const code = codeOf(ITEM);
    for (const price of [
      null,
      5,
      { kind: "unreadable" },
      { kind: "estimate", value: "12", low: 1, high: 1 },
      { kind: "estimate", value: 12, low: -1, high: 15 },
      { kind: "estimate", value: 12, low: 9, high: 1e13 },
    ]) {
      site.body = JSON.stringify({ prices: [{ code, price }, { price: BOW }] });
      expect(await find([ITEM])).toEqual([null]);
    }
    // JSON reads this number as infinity
    site.body = `{"prices":[{"code":"${code}","price":{"kind":"estimate","value":1e999,"low":1,"high":1}}]}`;
    expect(await find([ITEM])).toEqual([null]);
    site.body = JSON.stringify({
      prices: [{ code, price: { ...BOW, reliability: "x", other: 1 } }],
    });
    expect(await find([ITEM])).toEqual([
      { kind: "estimate", value: 12, low: 9, high: 15 },
    ]);
  });

  it("come back for the other items when one entry of the answer is no object", async () => {
    const entry = { code: codeOf(ITEM), price: BOW };
    site.body = JSON.stringify({ prices: [null, 5, "x", [entry], entry] });
    expect(await find([ITEM])).toEqual([BOW]);
  });

  it("are none without a sign-in, and nothing is sent", async () => {
    site.keys.clear();
    await expect(find([ITEM])).resolves.toBe(502);
    await vi.waitFor(() => {
      expect(link.state.status).toBe("signed-out");
    });
    site.requests.length = 0;
    expect(await find([ITEM])).toEqual([null]);
    expect(await save({ item: ITEM, price: BOW })).toBe(204);
    expect(site.requests).toEqual([]);
  });

  it("fail with one line in the log until they work again", async () => {
    const lines = () =>
      logger.history.split("\n").filter((line) => line.includes("[saved-pri"));
    site.failure = new Error("net::ERR_FAILED");
    for (let time = 0; time < 3; time++) expect(await find([ITEM])).toBe(502);
    expect(await save({ item: ITEM, price: BOW })).toBe(502);
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toContain(
      "warn [saved-prices] Cannot use them: net::ERR_FAILED",
    );
    site.failure = null;
    expect(await find([ITEM])).toEqual([null]);
    site.failure = 507;
    expect(await save({ item: ITEM, price: BOW })).toBe(502);
    expect(lines()[1]).toContain("the website answered 507");
    expect(logger.history).not.toMatch(/Doom Arch|key-0/);
  });

  it("fail when the website answers something else", async () => {
    for (const body of ["null", "{}", "<html>secret-text"]) {
      site.body = body;
      expect(await find([ITEM])).toBe(502);
    }
    expect(logger.history).toContain("the website's answer is not JSON");
    expect(logger.history).not.toMatch(/html|secret-text/);
  });
});

describe("the route", () => {
  it("answers no request without the header of the page", async () => {
    const question = JSON.stringify({ items: [ITEM], hours: 6 });
    const price = JSON.stringify({ item: ITEM, price: BOW });

    expect((await send("POST", question, {})).status).toBe(403);
    expect((await send("PUT", price, {})).status).toBe(403);

    expect(site.requests).toEqual([]);
    expect((await send("POST", question)).status).toBe(200);
  });

  it("takes only POST and PUT", async () => {
    const response = await send("GET");
    expect([response.status, response.headers.get("allow")]).toEqual([
      405,
      "POST, PUT",
    ]);
  });

  it("answers what is no JSON or too long with a 400, and logs no text of an item", async () => {
    const long = { items: ["x".repeat(8 * 1024 * 1024)], hours: 6 };
    for (const body of ["", '{"items":["Doom Arch', JSON.stringify(long)]) {
      expect((await send("POST", body)).status).toBe(400);
    }
    expect(site.requests).toEqual([]);
    expect(logger.history).toContain("the page sent no JSON");
    expect(logger.history).not.toContain("Doom Arch");
  });

  it.each([
    null,
    [],
    {},
    { items: ITEM, hours: 6 },
    { items: [5], hours: 6 },
    { items: [[ITEM]], hours: 6 },
    { items: ["x".repeat(20_001)], hours: 6 },
    { items: Array.from({ length: MOST_ITEMS + 1 }, () => "x"), hours: 6 },
    { items: [ITEM] },
    { items: [ITEM], hours: "6" },
    { items: [ITEM], hours: { a: 1 } },
    { items: [ITEM], hours: 0 },
    { items: [ITEM], hours: -1 },
    { items: [ITEM], hours: 168.5 },
  ])(
    "answers the question %j with a 400, and asks the website nothing",
    async (question) => {
      const response = await send("POST", JSON.stringify(question));
      expect(response.status).toBe(400);
      expect(site.requests).toEqual([]);
    },
  );

  it("takes as many items as a tab can have, for each hour that the website keeps", async () => {
    const items = Array.from({ length: MOST_ITEMS }, () => "x");
    expect(await find(items, 168)).toHaveLength(MOST_ITEMS);
    expect(await find([ITEM], 0.5)).toEqual([null]);
  });

  it.each([
    null,
    {},
    { item: 5, price: BOW },
    { price: BOW },
    { item: ITEM },
    { item: ITEM, price: null },
    { item: ITEM, price: { kind: "unreadable" } },
    { item: ITEM, price: { ...BOW, value: -1 } },
    { item: ITEM, price: { ...BOW, low: "9" } },
    { item: "x".repeat(20_001), price: BOW },
  ])("answers the price %j with a 400, and saves nothing", async (body) => {
    const response = await send("PUT", JSON.stringify(body));
    expect(response.status).toBe(400);
    expect(site.requests).toEqual([]);
  });

  it("saves only the fields of a price", async () => {
    const price = { ...BOW, extra: "x".repeat(1000), reliability: "odd" };
    const body = JSON.stringify({ item: ITEM, price, more: 1 });
    expect((await send("PUT", body)).status).toBe(204);
    expect(bodies()).toEqual([
      {
        code: codeOf(ITEM),
        price: { kind: "estimate", value: 12, low: 9, high: 15 },
      },
    ]);
  });
});
