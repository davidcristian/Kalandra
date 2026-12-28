import { describe, expect, it } from "vitest";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import { matchTab, pricesAt } from "@/web/appraiser/tab-items";

const place = (x: number, y: number, w = 1, h = 1) => ({ x, y, w, h });
const listing = (id: string, x: number, y: number, w = 1, h = 1) => ({
  id,
  ...place(x, y, w, h),
});

/** Ten items in a row, as listings and as places of a picture. */
const ROW = Array.from({ length: 10 }, (_, x) => listing(`l${x}`, x, 0));
const SHOWN = ROW.map(({ x, y }) => place(x, y));

describe("matchTab", () => {
  it("finds each listing at its item, beside items that are not listed", () => {
    const found = matchTab([...SHOWN, place(5, 5)], ROW);
    expect(found?.size).toBe(10);
    expect(found?.get("item-3-0")).toBe("l3");
  });

  it("takes the tab with 9 of 10 listings for the user's, and not with 8", () => {
    expect(matchTab(SHOWN.slice(1), ROW)?.size).toBe(9);
    expect(matchTab(SHOWN.slice(2), ROW)).toBeNull();
  });

  it("finds no tab without listings", () => {
    expect(matchTab(SHOWN, [])).toBeNull();
  });

  it("takes a tab with one listing only when it shows nothing else", () => {
    const listings = [listing("a", 0, 0)];
    expect(matchTab([place(0, 0)], listings)?.size).toBe(1);
    expect(matchTab([place(0, 0), place(4, 4)], listings)).toBeNull();
  });

  it("finds an item that the picture shows in two parts once, at its first part", () => {
    const parts = [place(0, 0, 2, 1), place(0, 1, 2, 2)];
    const found = matchTab(parts, [listing("a", 0, 0, 2, 3)]);
    expect([...(found ?? [])]).toEqual([["item-0-0", "a"]]);
  });

  it.each([
    ["a larger item", place(0, 0, 2, 2), listing("a", 0, 0)],
    ["a much smaller one", place(0, 0), listing("a", 0, 0, 2, 2)],
  ])("does not take %s at the place for the listing", (_, item, only) => {
    expect(matchTab([item], [only])).toBeNull();
  });
});

describe("pricesAt", () => {
  it("leaves out an item that waits or failed, so that a click prices it", () => {
    const prices = new Map<string, ListingPrice>([
      ["a", { status: "too-few" }],
      ["b", { status: "queued" }],
      ["c", { status: "failed", message: "" }],
      ["d", { status: "pricing" }],
    ]);
    const found = new Map(
      ["a", "b", "c", "d", "e"].map((id) => [`at-${id}`, id]),
    );
    expect([...pricesAt(found, prices).keys()]).toEqual(["at-a", "at-d"]);
  });
});
