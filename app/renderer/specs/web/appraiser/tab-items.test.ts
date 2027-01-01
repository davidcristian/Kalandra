import { describe, expect, it } from "vitest";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import {
  isLikelyTab,
  matchLikelyTab,
  matchTab,
  pricesAt,
} from "@/web/appraiser/tab-items";
import { findItems, type ItemPlace } from "@/web/stash-prices/picture-items";
import { tabSize } from "@/web/stash-prices/stash-grid";
import { DRAWING_MS, SyntheticFrame } from "../stash-prices/synthetic-stash";
import { filledTab } from "./filled-tab";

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

describe("isLikelyTab", () => {
  /** Returns the items that the app finds in a drawn picture of a tab at a window height of 1440. */
  function shownIn(quad: boolean, items: ItemPlace[]) {
    const grid = { left: 10, top: 10, cell: quad ? 35 : 70 };
    const image = new SyntheticFrame(860, 860);
    return findItems(
      image.stash(grid, quad ? 24 : 12, items),
      grid,
      tabSize(quad),
    );
  }

  it.each([
    ["normal", false],
    ["quad", true],
  ])(
    "takes a drawn %s tab that does not match for the user's, and not another one",
    (_, quad) => {
      const side = quad ? 24 : 12;
      const tab = filledTab(side, 46, 1);
      const other = filledTab(side, 46, 2);
      const withIds = (items: ItemPlace[]) =>
        items.map((item, at) => ({ ...item, id: `l${at}` }));

      const left = shownIn(
        quad,
        tab.filter((_item, at) => at % 3 !== 0),
      );
      expect(matchTab(left, withIds(tab))).toBeNull();
      expect(isLikelyTab(left, tab)).toBe(true);

      const ofBothTabs = [...tab, ...other.slice(0, 20)];
      const whole = shownIn(quad, tab);
      expect(matchTab(whole, withIds(ofBothTabs))).toBeNull();
      expect(isLikelyTab(whole, ofBothTabs)).toBe(true);

      expect(isLikelyTab(shownIn(quad, other), tab)).toBe(false);
    },
    DRAWING_MS,
  );

  it("takes none of 500 other tabs of gear for the user's", () => {
    const likely = Array.from({ length: 500 }, (_, seed) => seed).filter(
      (seed) =>
        isLikelyTab(filledTab(12, 46, seed + 500), filledTab(12, 46, seed)),
    );
    expect(likely).toEqual([]);
  });

  it("does not take a tab with items of one size for the user's", () => {
    const rings = filledTab(12, 46, 1, [[1, 1]]);
    expect(isLikelyTab(rings.slice(0, 30), rings)).toBe(false);
  });

  it("needs 10 items that are not of the most common size, and half of them", () => {
    const belts = (count: number) =>
      Array.from({ length: count }, (_, y) => place(0, y, 2, 1));
    const rings = Array.from({ length: 24 }, (_, y) => place(4, y));
    expect(isLikelyTab(belts(10), [...belts(20), ...rings])).toBe(true);
    expect(isLikelyTab(belts(9), [...belts(18), ...rings])).toBe(false);
    expect(isLikelyTab(belts(10), [...belts(21), ...rings])).toBe(false);
    expect(isLikelyTab(belts(10), [])).toBe(false);
  });
});

describe("matchLikelyTab", () => {
  const TAB = filledTab(12, 46, 1);
  const LISTED = TAB.map((item, at) => ({ ...item, id: `l${at}` }));
  const LEFT = TAB.filter((_, at) => at % 3 !== 0);

  it("finds the items that are left at their own listings", () => {
    const ids = LISTED.filter((_, at) => at % 3 !== 0).map(({ id }) => id);
    expect([...(matchLikelyTab(LEFT, LISTED) ?? []).values()]).toEqual(ids);
  });

  it("gives an item of another size at the place of a listing none", () => {
    const at = LEFT.findIndex(({ w, h }) => w * h > 1);
    const smaller = LEFT.map((item, index) =>
      index === at ? { ...item, w: 1, h: 1 } : item,
    );
    expect(matchLikelyTab(smaller, LISTED)?.size).toBe(LEFT.length - 1);
  });

  it("gives an item none where two listings have its place and size", () => {
    const twice = [...LISTED, { ...LISTED[1], id: "of another tab" }];
    const found = matchLikelyTab(LEFT, twice);
    expect(found?.size).toBe(LEFT.length - 1);
    expect([...(found?.values() ?? [])]).not.toContain("l1");
  });

  it("finds nothing in another tab, or without listings", () => {
    expect(matchLikelyTab(filledTab(12, 46, 2), LISTED)).toBeNull();
    expect(matchLikelyTab(TAB, [])).toBeNull();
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
