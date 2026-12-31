import { deleteProperty, setProperty } from "dot-prop";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Host } from "@/web/background/IPC";
import type { FetchResult } from "@/web/price-check/trade/fetch-result";
import {
  type ExchangeListing,
  readExchangeAnswer,
  readFetchAnswer,
  readSearchAnswer,
} from "@/web/price-check/trade/read-answers";
import { TradeResponseError } from "@/web/price-check/trade/trade-response";
import { savedListings } from "../sharing/fake-trade-site";
import { mainLog } from "./fake-trade-api";

const FAILED = "The trade site request failed (status 200).";

/** Changes the value at a path, or removes it when there is no value. */
function change<T extends object>(source: T, path: string, value?: unknown): T {
  if (value === undefined) deleteProperty(source, path);
  else setProperty(source, path, value);
  return source;
}

function exchangeListing(id: string): ExchangeListing {
  return {
    id,
    listing: {
      indexed: "2026-10-25T18:00:00Z",
      account: { name: "Seller01#0001", lastCharacterName: "Seller01" },
      offers: [
        {
          exchange: { currency: "exalted", amount: 2 },
          item: { amount: 1, stock: 40 },
        },
      ],
    },
  };
}

const search = () => ({ id: "query", result: ["a", "b"], total: 2 });
const exchange = (...listings: object[]) => ({
  id: "query",
  total: listings.length,
  result: Object.fromEntries(listings.map((listing, i) => [i, listing])),
});

beforeEach(() => {
  vi.mocked(Host.sendEvent).mockClear();
});

describe("an answer of another form", () => {
  it.each([
    ["search", readSearchAnswer, "id", {}],
    ["search", readSearchAnswer, "id", []],
    ["search", readSearchAnswer, "id", change(search(), "id", 5)],
    ["search", readSearchAnswer, "result", change(search(), "result")],
    ["search", readSearchAnswer, "result", change(search(), "result", {})],
    [
      "search",
      readSearchAnswer,
      "result",
      change(search(), "result", ["a", 5]),
    ],
    ["search", readSearchAnswer, "total", change(search(), "total")],
    ["search", readSearchAnswer, "total", change(search(), "total", "2")],
    ["search", readSearchAnswer, "total", change(search(), "total", -1)],
    ["fetch", readFetchAnswer, "result", {}],
    ["fetch", readFetchAnswer, "result", { result: null }],
    ["fetch", readFetchAnswer, "result", { result: { a: {} } }],
    ["currency exchange search", readExchangeAnswer, "id", {}],
    [
      "currency exchange search",
      readExchangeAnswer,
      "result",
      change(exchange(), "result"),
    ],
    [
      "currency exchange search",
      readExchangeAnswer,
      "total",
      change(exchange(), "total"),
    ],
  ])(
    "fails a %s and logs its wrong part, case %#",
    async (kind, read, wrong, answer) => {
      const reading = read(Response.json(answer));

      await expect(reading).rejects.toBeInstanceOf(TradeResponseError);
      await expect(reading).rejects.toThrow(FAILED);
      expect(mainLog()).toEqual([
        `warn Cannot read the trade site's answer to a ${kind} (status 200), missing or of another form: ${wrong}`,
      ]);
    },
  );

  it("throws the site's own error without a line in the log", async () => {
    const error = { code: 3, message: "Rate limit exceeded" };

    await expect(readSearchAnswer(Response.json({ error }))).rejects.toThrow(
      "Rate limit exceeded",
    );
    expect(mainLog()).toEqual([]);
  });
});

describe("readSearchAnswer", () => {
  it("returns the answer as the site sent it", async () => {
    const answer = { ...search(), inexact: true };

    expect(await readSearchAnswer(Response.json(answer))).toEqual(answer);
    expect(mainLog()).toEqual([]);
  });
});

describe("readFetchAnswer", () => {
  let good: FetchResult;
  let other: FetchResult;

  beforeEach(() => {
    [good, other] = savedListings();
  });

  const idsOf = async (...result: unknown[]) =>
    (await readFetchAnswer(Response.json({ result }))).map(({ id }) => id);

  it("returns every saved listing and leaves out those that are gone", async () => {
    const saved = savedListings();

    expect(await idsOf(null, ...saved, null)).toEqual(
      saved.map(({ id }) => id),
    );
    expect(mainLog()).toEqual([]);
  });

  it.each([
    ["id", undefined],
    ["listing.indexed", 5],
    ["listing.account.name", undefined],
    ["listing.price", "1 divine"],
    ["listing.price", { amount: "1", currency: "divine" }],
    ["listing.price", { amount: 1 }],
    ["item", null],
    ["item.stackSize", "20"],
    ["item.properties", {}],
    ["item.properties", [null]],
    ["item.properties", [{ name: "Quality", type: 6 }]],
    ["item.properties", [{ name: "Quality", type: 6, values: [null] }]],
    ["item.gemSockets", 4],
    ["item.socketedItems", [null]],
    ["item.socketedItems", [{ gemSockets: 4 }]],
  ])("leaves out a listing whose %s is %j", async (path, value) => {
    expect(await idsOf(change(other, path, value), good)).toEqual([good.id]);
    expect(mainLog()).toEqual([
      `warn Left out 1 of 2 listings of the trade site, missing or of another form: ${path}`,
    ]);
  });

  it.each([
    [[{ id: "a" }], 1],
    [[null, { id: "a" }, { id: "b" }, null], 2],
  ])(
    "fails the answer %j, in which no listing can be read",
    async (result, count) => {
      const reading = readFetchAnswer(Response.json({ result }));

      await expect(reading).rejects.toBeInstanceOf(TradeResponseError);
      await expect(reading).rejects.toThrow(FAILED);
      expect(mainLog()).toEqual([
        `warn Left out ${count} of ${count} listings of the trade site, missing or of another form: listing.indexed`,
      ]);
    },
  );

  it.each([[[]], [[null, null]]])(
    "returns no listings for %j, without an error",
    async (result) => {
      expect(await idsOf(...result)).toEqual([]);
      expect(mainLog()).toEqual([]);
    },
  );

  it("names each wrong part once for several listings", async () => {
    const answer = [{ id: "a" }, "b", { id: "c" }, good];

    expect(await idsOf(...answer)).toEqual([good.id]);
    expect(mainLog()).toEqual([
      "warn Left out 3 of 4 listings of the trade site, missing or of another form: listing.indexed, id",
    ]);
  });

  it.each([
    ["listing.price", undefined],
    ["listing.price", null],
    ["listing.account.online", null],
    ["item.properties", undefined],
    ["item.properties", [{ name: "Quality", type: 6, values: [] }]],
    ["item.explicitMods", [null]],
  ])("keeps a listing whose %s is %j", async (path, value) => {
    expect(await idsOf(change(other, path, value), good)).toEqual([
      other.id,
      good.id,
    ]);
    expect(mainLog()).toEqual([]);
  });
});

describe("readExchangeAnswer", () => {
  it.each([
    ["id", undefined],
    ["listing.indexed", undefined],
    ["listing.account.name", undefined],
    ["listing.offers", undefined],
    ["listing.offers", [null]],
    ["listing.offers", [{ exchange: { currency: "exalted", amount: 1 } }]],
  ])("leaves out a listing whose %s is %j", async (path, value) => {
    const good = exchangeListing("good");
    const bad = change(exchangeListing("bad"), path, value);

    expect(
      await readExchangeAnswer(Response.json(exchange(bad, good))),
    ).toEqual({ id: "query", total: 2, listings: [good] });
    expect(mainLog()).toEqual([
      `warn Left out 1 of 2 listings of the trade site, missing or of another form: ${path}`,
    ]);
  });

  it("fails an answer in which no listing can be read", async () => {
    const reading = readExchangeAnswer(
      Response.json(exchange({ id: "a" }, { id: "b" })),
    );

    await expect(reading).rejects.toBeInstanceOf(TradeResponseError);
    await expect(reading).rejects.toThrow(FAILED);
    expect(mainLog()).toEqual([
      "warn Left out 2 of 2 listings of the trade site, missing or of another form: listing.indexed",
    ]);
  });

  it("reads an answer without listings, also when its result is a list", async () => {
    const empty = { id: "query", total: 0, listings: [] };

    expect(await readExchangeAnswer(Response.json(exchange()))).toEqual(empty);
    expect(
      await readExchangeAnswer(Response.json({ ...exchange(), result: [] })),
    ).toEqual(empty);
    expect(mainLog()).toEqual([]);
  });
});
