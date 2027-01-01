import { beforeEach, describe, expect, it, vi } from "vitest";
import { MagicGoldRing, RareItem } from "@specs/Parser/items";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard, type ParsedItem } from "@/parser";
import type * as Leagues from "@/web/background/Leagues";
import type { SearchAnswers } from "@/web/price-check/sharing/build-sample";
import type { FetchResult } from "@/web/price-check/trade/fetch-result";
import { searchPrice } from "@/web/stash-prices/price-item";
import {
  openTradeSite,
  savedListings,
} from "../price-check/sharing/fake-trade-site";
import { mainLog } from "../price-check/trade/fake-trade-api";

vi.mock("@/web/background/Leagues", async (importOriginal) => {
  const { shallowRef } = await import("vue");
  const selected = { id: "Standard", realm: "pc-ggg", isPopular: true };
  return {
    ...(await importOriginal<typeof Leagues>()),
    useLeagues: () => ({
      selectedId: shallowRef("Standard"),
      selected: shallowRef(selected),
    }),
  };
});

const FAILED = "The trade site request failed (status 200).";

/** A new league for each search, since one with the same body and league is answered from memory. */
let searches = 0;
let item: ParsedItem;
let finished: SearchAnswers[];
let asked: string[];

/** Removes what the price check reads of these listings, except for the ID. */
function makeUnreadable(listings: FetchResult[]) {
  for (const listing of listings) Object.assign(listing, { listing: null });
}

/** Prices the item on a trade site with these listings, which `change` can change first. */
async function price(
  listings: FetchResult[],
  change: (site: ReturnType<typeof openTradeSite>) => void = () => {},
) {
  const site = openTradeSite(listings);
  await site.loadPrices();
  change(site);
  searches += 1;
  asked = site.asked;
  return await searchPrice(item, {
    league: `League ${searches}`,
    accountName: "Seller04#0004",
    holdFetch: async () => await Promise.resolve(null),
    onFinished: (_body, answers) => {
      finished.push(answers);
    },
  });
}

/** Returns how often the last price asked for listings. */
const fetches = () => asked.filter((path) => path.startsWith("fetch/")).length;

beforeEach(async () => {
  setupTests({
    accountName: "Seller04#0004",
    widgets: [priceCheckWidgetMock({ coreCurrency: "exalted" })],
  });
  await init("en");
  [finished, asked] = [[], []];
  item = parseClipboard(RareItem.rawText)._unsafeUnwrap();
});

describe("a second fetch without a readable listing", () => {
  it("leaves the price of the first 10 listings", async () => {
    const firstOnly = await price(savedListings().slice(0, 10));
    expect(firstOnly).toMatchObject({ status: "priced", source: "listings" });
    expect(fetches()).toBe(1);

    const listings = savedListings().slice(0, 20);
    makeUnreadable(listings.slice(10));
    expect(await price(listings)).toEqual(firstOnly);
    expect(fetches()).toBe(2);
    expect(finished.map(({ asked, rows }) => [asked, rows.length])).toEqual([
      [10, 10],
      [20, 10],
    ]);
    expect(mainLog()).toEqual([
      expect.stringContaining("warn Left out 10 of 10 listings"),
    ]);
  });

  it("makes no price of two sellers", async () => {
    const listings = savedListings().slice(0, 20);
    const sellers = listings.slice(0, 2).map(({ listing }) => listing.account);
    listings.slice(0, 10).forEach(({ listing }, at) => {
      listing.account = sellers[at % 2];
    });
    makeUnreadable(listings.slice(10));

    expect(await price(listings)).toEqual({ status: "too-few" });
  });
});

it("prices a corrupted item from corrupted listings", async () => {
  item = parseClipboard(
    `${RareItem.rawText}--------\nCorrupted\n`,
  )._unsafeUnwrap();
  let site: ReturnType<typeof openTradeSite> | undefined;

  await price(savedListings().slice(0, 10), (opened) => {
    site = opened;
  });

  expect(site?.searched).toHaveProperty(
    "query.filters.misc_filters.filters.corrupted.option",
    "true",
  );
});

it("prices a magic item from listings of its category and rarity with its valuable modifier and the same empty suffix", async () => {
  item = parseClipboard(
    MagicGoldRing.rawText.replace(/\{ Suffix[^]*$/, ""),
  )._unsafeUnwrap();
  let site: ReturnType<typeof openTradeSite> | undefined;

  const priced = await price(savedListings().slice(0, 20), (opened) => {
    site = opened;
  });

  expect(priced).toMatchObject({ status: "priced", source: "listings" });
  const typeFilters = {
    category: { option: "accessory.ring" },
    rarity: { option: "magic" },
  };
  const emptySuffix = {
    id: "pseudo.pseudo_number_of_empty_suffix_mods",
    value: { min: 1 },
    disabled: false,
  };
  const attackDamage = { id: "explicit.stat_3032590688", disabled: false };
  expect(site?.searched).toMatchObject({
    query: {
      filters: { type_filters: { filters: typeFilters } },
      stats: [
        {
          type: "and",
          filters: expect.arrayContaining([
            expect.objectContaining(attackDamage),
            expect.objectContaining(emptySuffix),
          ]),
        },
      ],
    },
  });
  expect(site?.searched).not.toHaveProperty("query.type");
  expect(site?.searched).not.toHaveProperty(
    "query.filters.type_filters.filters.ilvl",
  );
});

describe("the search fails", () => {
  it("when no listing of the first fetch can be read, and sends no second one", async () => {
    const listings = savedListings().slice(0, 20);
    makeUnreadable(listings.slice(0, 10));

    await expect(price(listings)).rejects.toThrow(FAILED);
    expect(fetches()).toBe(1);
    expect(finished).toEqual([]);
  });

  it("when every listing of the first fetch is gone and none of the second can be read", async () => {
    const listings = savedListings().slice(0, 20);
    makeUnreadable(listings.slice(10));

    const failing = price(listings, (site) => {
      for (const { id } of site.listings.slice(0, 10)) site.ended.add(id);
    });
    await expect(failing).rejects.toThrow(FAILED);
    expect(fetches()).toBe(2);
  });

  it("when the trade site sends an error for the second fetch", async () => {
    const failing = price(savedListings().slice(0, 20), (site) => {
      site.onFetch = () => {
        site.failsFetches = fetches() === 2;
      };
    });
    await expect(failing).rejects.toThrow("(status 502)");
  });
});
