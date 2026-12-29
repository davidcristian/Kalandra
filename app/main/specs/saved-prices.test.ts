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
import {
  type PriceToSave,
  SAVED_PRICES_ROUTE,
  type SavedPrice,
  type SavedPricesAnswer,
  type SavedPricesQuestion,
} from "../../ipc/saved-prices";
import { AccountLink } from "../src/account/AccountLink";
import type { KeyStore } from "../src/account/key-store";
import { addSavedPriceRoutes, codeOf } from "../src/account/saved-prices";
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

const send = async (method: string, body?: string) =>
  await fetch(`http://127.0.0.1:${port}${SAVED_PRICES_ROUTE}`, {
    method,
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
    ]) {
      site.body = JSON.stringify({ prices: [{ code, price }, { price: BOW }] });
      expect(await find([ITEM])).toEqual([null]);
    }
    site.body = JSON.stringify({
      prices: [{ code, price: { ...BOW, reliability: "x", other: 1 } }],
    });
    expect(await find([ITEM])).toEqual([
      { kind: "estimate", value: 12, low: 9, high: 15 },
    ]);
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
    for (const body of ["null", "{}", "<html>"]) {
      site.body = body;
      expect(await find([ITEM])).toBe(502);
    }
  });
});

describe("the route", () => {
  it("takes only POST and PUT", async () => {
    const response = await send("GET");
    expect([response.status, response.headers.get("allow")]).toEqual([
      405,
      "POST, PUT",
    ]);
  });

  it("answers what is no JSON or too long with an error", async () => {
    const long = { items: ["x".repeat(8 * 1024 * 1024)], hours: 6 };
    for (const body of ["", "{", JSON.stringify(long)]) {
      expect((await send("POST", body)).status).toBe(502);
    }
    expect(site.requests).toEqual([]);
  });
});
