import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestFilters, createTestItem } from "@specs/helper";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import type { FetchResult } from "@/web/price-check/trade/fetch-result";
import { useTradeApi } from "@/web/price-check/trade/trade-api";
import { savedListings } from "../sharing/fake-trade-site";
import { answerTradeRequests, mainLog } from "./fake-trade-api";

const FAILED = "The trade site request failed (status 200).";
const RATE_LIMITED = { error: { code: 3, message: "Rate limit exceeded" } };

let searches = 0;
let api: ReturnType<typeof useTradeApi>;

/** Returns saved listings with new IDs, since the app keeps the answers to old ones. */
function listings(count: number): FetchResult[] {
  const saved = savedListings();
  return Array.from({ length: count }, (_, i) => ({
    ...saved[i % saved.length],
    id: `listing-${searches}-${i}`,
  }));
}

/** Returns listings that make one row, so the search loads every part. */
function oneSellerListings(count: number): FetchResult[] {
  const [{ listing }] = savedListings();
  return listings(count).map((saved) => ({ ...saved, listing }));
}

const part = (from: FetchResult[], start: number) => ({
  result: from.slice(start, start + 10),
});
/** The same part, with only the ID and the item of each listing. */
const unreadable = (from: FetchResult[], start: number) => ({
  result: part(from, start).result.map(({ id, item }) => ({ id, item })),
});

/** Searches `found` and answers each request for listings with the next of `parts`. */
async function search(found: FetchResult[], ...parts: object[]) {
  const answer = {
    id: `query-${searches}`,
    result: found.map(({ id }) => id),
    total: found.length,
  };
  const asked = answerTradeRequests(answer, ...parts);
  await searchAgain();
  return asked;
}

async function searchAgain() {
  const filters = createTestFilters({ league: `League ${searches}` });
  await api.search(filters, [], createTestItem());
}

const rows = () =>
  api.groupedResults.value.reduce((sum, row) => sum + row.listedTimes, 0);

beforeAll(async () => {
  setupTests();
  await init("en");
});

beforeEach(() => {
  setupTests();
  searches += 1;
  api = useTradeApi();
});

describe("a later part of a search without a readable listing", () => {
  it("leaves the 10 rows of the first part when the 11th listing has another form", async () => {
    const found = listings(11);
    await search(found, part(found, 0), unreadable(found, 10));

    expect(api.error.value).toBeNull();
    expect(rows()).toBe(10);
    expect(mainLog()).toEqual([
      "warn Left out 1 of 1 listings of the trade site, missing or of another form: listing.indexed",
    ]);
  });

  it("leaves them when the whole answer has another form", async () => {
    const found = listings(20);
    await search(found, part(found, 0), {});

    expect(api.error.value).toBeNull();
    expect(rows()).toBe(10);
    expect(mainLog()).toHaveLength(1);
    expect(mainLog()[0]).toContain("answer to a fetch (status 200)");
  });

  it("ends the search, whichever part it is", async () => {
    const found = oneSellerListings(50);
    expect(await search(found, part(found, 0), unreadable(found, 10))).toEqual([
      "search",
      "fetch",
      "fetch",
    ]);
    expect([api.error.value, rows()]).toEqual([null, 10]);

    searches += 1;
    const next = oneSellerListings(50);
    const parts = [part(next, 0), part(next, 10), unreadable(next, 20)];
    expect(await search(next, ...parts)).toEqual([
      "search",
      ...Array(3).fill("fetch"),
    ]);
    expect([api.error.value, rows()]).toEqual([null, 20]);
  });

  it("is asked for again by the next search, which keeps the readable part", async () => {
    const found = listings(20);
    await search(found, part(found, 0), unreadable(found, 10));
    const asked = answerTradeRequests(part(found, 10));
    await searchAgain();

    expect(asked).toEqual(["fetch"]);
    expect([api.error.value, rows()]).toEqual([null, 20]);
  });
});

describe("a search shows the error", () => {
  it("of a first part without a readable listing, also when the second has some", async () => {
    const found = listings(20);
    await search(found, unreadable(found, 0), part(found, 10));

    expect(api.error.value).toBe(FAILED);
    expect(rows()).toBe(0);
  });

  it("of the second part when every listing of the first is gone", async () => {
    const found = listings(11);
    const gone = { result: Array(10).fill(null) };
    await search(found, gone, unreadable(found, 10));

    expect(api.error.value).toBe(FAILED);
  });

  it("that the trade site itself sends for a later part", async () => {
    const found = listings(20);
    await search(found, part(found, 0), RATE_LIMITED);

    expect(api.error.value).toBe("Rate limit exceeded");
  });
});
