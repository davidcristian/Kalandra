import { describe, expect, it } from "vitest";
import { TradeResponseError } from "@/web/price-check/trade/trade-response";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import { readListing, readSearch } from "@/web/appraiser/stash-listings";
import { longSearchCount } from "@/web/appraiser/stash-requests";
import {
  clampBudget,
  clampInterval,
  clampPace,
} from "@/web/appraiser/reader-settings";
import { SAVED, type SavedResult } from "./fake-trade-site";

describe("readSearch", () => {
  it("returns the query id, the listing ids and the total", () => {
    const data = { id: "q1", result: ["a", "b"], total: 150, inexact: false };

    expect(readSearch(data, 200)).toEqual({
      queryId: "q1",
      ids: ["a", "b"],
      total: 150,
      isExact: true,
    });
    expect(readSearch({ ...data, inexact: true }, 200).isExact).toBe(false);
  });

  it.each([
    ["no query id", { result: [], total: 0 }],
    ["an id that is not text", { id: "q1", result: [1], total: 1 }],
    ["no total", { id: "q1", result: [] }],
    ["a list", []],
  ])("throws a TradeResponseError for a result with %s", (_, data) => {
    expect(() => readSearch(data, 200)).toThrow(TradeResponseError);
  });
});

describe("readListing", () => {
  it("reads a saved fetch result without a name as an empty name", () => {
    const listing = readListing(structuredClone(SAVED[0]));

    expect(listing).toMatchObject({
      name: "",
      typeLine: "Collector's Corsair Cap of Curvation",
      stashName: "9",
      x: 2,
      y: 2,
      w: 2,
      h: 2,
    });
  });

  it.each([
    [
      "no stash",
      (r: SavedResult) => Reflect.deleteProperty(r.listing, "stash"),
    ],
    ["no item id", (r: SavedResult) => Reflect.deleteProperty(r.item, "id")],
    ["a negative x", (r: SavedResult) => (r.listing.stash.x = -1)],
    ["a width that is not a number", (r: SavedResult) => (r.item.w = "2")],
    ["no item", (r: SavedResult) => Reflect.deleteProperty(r, "item")],
  ])("returns undefined for a result with %s", (_, change) => {
    const result = structuredClone(SAVED[0]);
    change(result);

    expect(readListing(result)).toBeUndefined();
  });

  it("returns undefined for a null result, which the site sends for a listing that is gone", () => {
    expect(readListing(null)).toBeUndefined();
  });
});

describe("longSearchCount", () => {
  it("returns the hits of the limiter with the longest window, once it is 3 hours or more", () => {
    const short = new RateLimiter(8, 12);
    const long = new RateLimiter(600, 10802);
    long.addHits(250);
    short.addHits(3);

    expect(longSearchCount([short, long])).toBe(250);
    expect(longSearchCount([new RateLimiter(600, 21602), long])).toBe(0);
    expect(longSearchCount([short])).toBeUndefined();
    expect(longSearchCount([])).toBeUndefined();
  });
});

describe("the interval and budget settings", () => {
  it("checks every 5 minutes at most and once a day at least, and uses 10 minutes for a value that is not a number", () => {
    expect([1, 5, 12.4, 1440, 35_792, Number.NaN].map(clampInterval)).toEqual([
      5, 5, 12, 1440, 1440, 10,
    ]);
  });

  it("keeps the budget between 0 and 600, and uses 400 for a value that is not a number", () => {
    expect([-5, 0, 12.6, 90, Number.NaN].map(clampPace)).toEqual([
      1, 1, 13, 60, 40,
    ]);
    expect([-5, 0, 250.6, 900, Number.NaN].map(clampBudget)).toEqual([
      0, 0, 251, 600, 400,
    ]);
  });
});
