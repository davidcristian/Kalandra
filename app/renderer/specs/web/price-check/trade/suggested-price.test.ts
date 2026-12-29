import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { present } from "@specs/present";
import {
  inDivines,
  PricedListing,
  suggestPrice,
} from "@/web/price-check/trade/suggested-price";

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse("2026-12-23T12:00:00Z");
const hoursAgo = (hours: number) => ({ listedAt: NOW - hours * HOUR });

/** A listing that has been up for a day. */
function listing(
  priceDivines: number | undefined,
  accountName: string,
  change: Partial<PricedListing> = {},
): PricedListing {
  return {
    priceDivines,
    accountName,
    isMine: false,
    isInstantBuyout: true,
    ...hoursAgo(24),
    ...change,
  };
}

/** One instant buyout listing for each price, each from its own seller. */
function sellers(...prices: number[]): PricedListing[] {
  return prices.map((price, i) => listing(price, `seller-${i}`));
}

describe("inDivines", () => {
  it("multiplies the amount by the rate of its currency", () => {
    const price = { amount: 4, currency: "alch" };

    expect(inDivines(price, { primaryValue: 0.25 })).toBe(1);
  });

  it("takes a Divine Orb price as it is, with or without a rate", () => {
    expect(inDivines({ amount: 3, currency: "divine" }, null)).toBe(3);
  });

  it("returns undefined without a rate, a price or a positive amount", () => {
    const rate = { primaryValue: 1 };

    expect(inDivines({ amount: 2, currency: "vaal" }, null)).toBeUndefined();
    expect(inDivines(undefined, rate)).toBeUndefined();
    expect(inDivines({ amount: 0, currency: "alch" }, rate)).toBeUndefined();
  });
});

describe("suggestPrice", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** One listing for each price and its hours, each from its own seller. */
  const aged = (...asks: [price: number, hours: number][]) =>
    asks.map(([price, hours], i) =>
      listing(price, `aged-${i}`, hoursAgo(hours)),
    );

  /** The cheapest listings of a real amulet. */
  const AMULET = aged(
    [9, 5],
    [20, 1],
    [20, 0.6],
    [22, 0.2],
    [30, 10],
    [35, 4],
    [35, 12],
    [40, 9],
    [40, 5],
    [42, 0.3],
    [44, 1],
    [45, 6],
    [49, 8],
    [49, 19],
    [50, 4],
    [50, 11],
    [55, 24],
    [60, 4],
  );

  it("takes the 25% point of sellers with the same age, in a range from 10% to 50%", () => {
    const prices = Array.from({ length: 20 }, (_, i) => i + 1);

    expect(suggestPrice(sellers(...prices))).toEqual({
      price: 5,
      low: 2,
      high: 10,
      reliability: "low",
      sellers: 20,
      leftOut: 0,
    });
  });

  it("gives a new listing little weight, so desperate sellers do not set the price", () => {
    const desperate = aged([10, 1], [11, 2], [12, 0.5]).map((ask) => ({
      ...ask,
      accountName: `desperate-${ask.priceDivines}`,
    }));

    expect(suggestPrice(AMULET)).toMatchObject({
      price: 35,
      low: 30,
      high: 45,
      reliability: "medium",
    });
    expect(suggestPrice([...desperate, ...AMULET])?.price).toBe(35);
  });

  it("lowers the price for cheap listings that no one bought", () => {
    const unsold = [10, 11, 12].map((price) =>
      listing(price, `unsold-${price}`, hoursAgo(72)),
    );

    expect(suggestPrice([...unsold, ...AMULET])?.price).toBeLessThan(25);
  });

  it("compares the ages with those of the same item", () => {
    const soldWithinHours = aged([10, 0.5], [10, 0.5], [11, 1], [30, 10]);

    expect(suggestPrice(soldWithinHours)?.price).toBe(10);
  });

  it("counts an age from days on much like one of 12 hours", () => {
    const old = aged([10, 60], [11, 60], [20, 2000], [20, 2000], [20, 2000]);

    expect(suggestPrice(old)?.price).toBe(11);
  });

  it("never takes the cheapest seller alone", () => {
    const listings = aged([1, 90], [10, 1], [12, 1]);

    expect(suggestPrice(listings)).toMatchObject({ price: 10, low: 1 });
  });

  it("counts a listing with an unreadable time as new", () => {
    const unknown = listing(1, "unknown", { listedAt: NaN });

    expect(suggestPrice([unknown, ...sellers(10, 10, 10)])).toMatchObject({
      price: 10,
      low: 10,
      sellers: 4,
    });
  });

  it("counts each seller once, at the seller's cheapest listing", () => {
    const listings = [
      listing(5, "many"),
      listing(2, "many"),
      listing(9, "many"),
      listing(4, "other"),
      listing(6, "third"),
    ];

    expect(suggestPrice(listings)).toMatchObject({
      price: 4,
      low: 2,
      high: 4,
      sellers: 3,
    });
  });

  it("leaves out the user's own listings and listings without a value", () => {
    const listings = [
      listing(0.5, "me", { isMine: true }),
      listing(undefined, "unknown currency"),
      listing(0, "no price"),
      ...sellers(2, 2, 2),
    ];

    expect(suggestPrice(listings)).toMatchObject({ low: 2, sellers: 3 });
  });

  it("leaves out a cheap listing that is not instant buyout, but keeps a cheap instant one", () => {
    const fixer = listing(3.9, "fixer", { isInstantBuyout: false });
    const atLimit = listing(4, "fixer", { isInstantBuyout: false });
    const instant = listing(3.9, "instant");
    const rest = sellers(10, 10, 10, 10);

    expect(suggestPrice([fixer, ...rest])).toMatchObject({
      low: 10,
      sellers: 4,
      leftOut: 1,
    });
    expect(suggestPrice([atLimit, ...rest])?.leftOut).toBe(0);
    expect(suggestPrice([instant, ...rest])).toMatchObject({
      low: 3.9,
      sellers: 5,
      leftOut: 0,
    });
  });

  it("returns null for fewer than three sellers", () => {
    expect(suggestPrice([])).toBeNull();
    expect(suggestPrice([listing(3, "only"), listing(4, "only")])).toBeNull();
    expect(suggestPrice(sellers(1, 2))).toBeNull();
    const fixer = listing(1, "fixer", { isInstantBuyout: false });
    expect(suggestPrice([fixer, ...sellers(10, 10)])).toBeNull();
  });

  it("rates the reliability from the number of sellers and the range", () => {
    const rate = (count: number, high: number) =>
      suggestPrice(
        sellers(
          ...Array.from({ length: count }, (_, i) =>
            i < Math.ceil(count / 2) - 1 ? 10 : high,
          ),
        ),
      )?.reliability;

    expect([rate(15, 12.5), rate(15, 12.6), rate(14, 12.5)]).toEqual([
      "high",
      "medium",
      "medium",
    ]);
    expect([rate(8, 30), rate(8, 30.1), rate(7, 10)]).toEqual([
      "medium",
      "low",
      "low",
    ]);
  });

  it("rates a range of exactly three times as medium, whatever the rate", () => {
    const rate = 0.002712;
    const prices = [1, 1, 1, 1, 3, 3, 3, 3, 3].map((amount) => amount * rate);
    const estimate = present(suggestPrice(sellers(...prices)));

    expect(estimate.high / estimate.low).toBeGreaterThan(3);
    expect(estimate.reliability).toBe("medium");
  });

  it("is at most medium reliable when the search matched more than 1000 listings", () => {
    const same = sellers(...Array.from({ length: 20 }, () => 10));
    const rate = (matched: number) => suggestPrice(same, matched)?.reliability;

    expect([rate(1000), rate(1001), rate(10000)]).toEqual([
      "high",
      "medium",
      "medium",
    ]);
    expect(suggestPrice(sellers(10, 10, 10), 10000)?.reliability).toBe("low");
  });
});
