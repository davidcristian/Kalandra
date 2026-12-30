import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { init } from "@/assets/data";
import { useTradeApi } from "@/web/price-check/trade/trade-api";
import type * as Trade from "@/web/price-check/trade/pathofexile-trade";
import type { PricingResult } from "@/web/price-check/trade/pathofexile-trade";
import type { SearchResult } from "@/web/price-check/trade/trade-request";
import { createTestFilters, createTestItem } from "@specs/helper";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { settle } from "./held-requests";
import {
  answerTradeRequests,
  mainLog,
} from "./price-check/trade/fake-trade-api";
import { savedListings as savedAnswers } from "./price-check/sharing/fake-trade-site";

/**
 * The trade site in memory: a saved search for each league, its listings, and fetches held by query id. With `real`
 * set, the requests go through the real module to a fake API.
 */
const site = vi.hoisted(() => ({
  searches: new Map<string, SearchResult>(),
  listings: new Map<string, PricingResult>(),
  held: new Map<string, Promise<PricingResult[]>>(),
  real: null as typeof Trade | null,
}));

vi.mock("@/web/price-check/trade/pathofexile-trade", () => ({
  createTradeRequest: () => ({}),
  requestTradeResultList: async (
    request: Parameters<typeof Trade.requestTradeResultList>[0],
    league: string,
  ) => {
    if (site.real) {
      return await site.real.requestTradeResultList(request, league);
    }
    const search = site.searches.get(league);
    if (!search) throw new Error(`No search for ${league}`);
    return search;
  },
  requestResults: async (
    queryId: string,
    ids: string[],
    opts: { accountName: string },
  ) =>
    site.real?.requestResults(queryId, ids, opts) ??
    site.held.get(queryId) ??
    ids.flatMap((id) => site.listings.get(id) ?? []),
}));

interface SavedListing {
  id: string;
  listing: {
    price: { amount: number; currency: string };
    account: { name: string; lastCharacterName: string };
  };
}

/** The 21 listings of specs/docs/fetchResponses.json; the 8th has the 2nd one's seller and price. */
function savedListings(): PricingResult[] {
  const file = path.resolve(__dirname, "../docs/fetchResponses.json");
  const saved: { result: SavedListing[] } = JSON.parse(
    fs.readFileSync(file, "utf8"),
  );
  return saved.result.map(({ id, listing }) => ({
    ...listingOf(id),
    priceAmount: listing.price.amount,
    priceCurrency: listing.price.currency,
    accountName: listing.account.name,
    ign: listing.account.lastCharacterName,
  }));
}

function oneSellerListings(count: number): PricingResult[] {
  return Array.from({ length: count }, (_, i) => listingOf(`copy-${i}`));
}

function saveSearch(league: string, listings: PricingResult[]) {
  for (const listing of listings) site.listings.set(listing.id, listing);
  site.searches.set(league, {
    id: league,
    result: listings.map((listing) => listing.id),
    total: listings.length,
  });
}

describe("useTradeApi", () => {
  let api: ReturnType<typeof useTradeApi>;

  const search = (league: string) =>
    api.search(createTestFilters({ league }), [], createTestItem());
  const rows = () =>
    api.groupedResults.value.map((row) => [row.id, row.listedTimes]);

  beforeEach(() => {
    setupTests();
    site.searches.clear();
    site.listings.clear();
    site.held.clear();
    site.real = null;
    api = useTradeApi();
  });

  it("initializes error and results as empty", () => {
    expect(api.error.value).toBeNull();
    expect(api.searchResult.value).toBeNull();
  });

  it("sets the error of a search that fails and shows no rows", async () => {
    await search("Standard");

    expect(api.error.value).toBe("No search for Standard");
    expect(api.searchResult.value).toBeNull();
    expect(rows()).toEqual([]);
  });

  it("shows no rows for a search without results", async () => {
    saveSearch("Standard", []);

    await search("Standard");

    expect(api.error.value).toBeNull();
    expect(api.searchResult.value?.total).toBe(0);
    expect(rows()).toEqual([]);
  });

  it("reads the first two pages and groups a seller's listings at one price", async () => {
    const listings = savedListings().slice(0, 20);
    saveSearch("Standard", listings);

    await search("Standard");

    const expected = listings
      .filter((_, i) => i !== 7)
      .map((listing) => [listing.id, listing.id === listings[1].id ? 2 : 1]);
    expect(rows()).toEqual(expected);
  });

  it("stops reading once it has 10 rows with 7 of them listed at most twice", async () => {
    const listings = savedListings();
    saveSearch("Standard", listings);

    await search("Standard");

    expect(rows()).toHaveLength(19);
    expect(rows().map(([id]) => id)).not.toContain(listings[20].id);
  });

  it("reads one more page at a time while the listings make few rows", async () => {
    saveSearch("Standard", oneSellerListings(35));

    await search("Standard");

    expect(rows()).toEqual([["copy-0", 35]]);
  });

  it("reads at most 100 listings", async () => {
    saveSearch("Standard", oneSellerListings(150));

    await search("Standard");

    expect(rows()).toEqual([["copy-0", 100]]);
  });

  it("keeps the newer search's state when an older search fails later", async () => {
    const olderListings = Promise.withResolvers<PricingResult[]>();
    saveSearch("older", [listingOf("older-listing")]);
    saveSearch("newer", [listingOf("newer-listing")]);
    site.held.set("older", olderListings.promise);

    const older = search("older");
    await settle();
    await search("newer");
    olderListings.reject(new Error("Rate limit exceeded"));
    await older;

    expect(api.error.value).toBeNull();
    expect(api.searchResult.value?.id).toBe("newer");
    expect(rows()).toEqual([["newer-listing", 1]]);
  });

  it("drops the rows, the total and a search that still runs when it is cleared", async () => {
    const heldListings = Promise.withResolvers<PricingResult[]>();
    saveSearch("shown", [listingOf("shown-listing")]);
    saveSearch("held", [listingOf("held-listing")]);
    site.held.set("held", heldListings.promise);

    await search("shown");
    expect(rows()).toHaveLength(1);
    api.clear();
    expect(api.searchResult.value).toBeNull();
    expect(rows()).toEqual([]);

    const running = search("held");
    api.clear();
    heldListings.resolve([listingOf("held-listing")]);
    await running;
    expect(api.searchResult.value).toBeNull();
    expect(rows()).toEqual([]);
  });

  describe("with the answers of the trade site", () => {
    beforeEach(async () => {
      await init("en");
      site.real = await vi.importActual<typeof Trade>(
        "@/web/price-check/trade/pathofexile-trade",
      );
    });

    it("shows a search of another form as a failed request, and Retry asks again", async () => {
      const [listing] = savedAnswers();
      const asked = answerTradeRequests(
        {},
        { id: "query", result: [listing.id], total: 1 },
        { result: [listing] },
      );

      await search("Search of another form");
      expect(api.error.value).toBe(
        "The trade site request failed (status 200).",
      );
      expect(mainLog()).toHaveLength(1);

      await search("Search of another form");
      expect(api.error.value).toBeNull();
      expect(rows()).toEqual([[listing.id, 1]]);
      expect(asked).toEqual(["search", "search", "fetch"]);
    });

    it("shows a fetch without a readable listing as a failed request, and Retry asks again", async () => {
      const listing = present(savedAnswers().at(4));
      const asked = answerTradeRequests(
        { id: "query", result: [listing.id], total: 1 },
        { result: [{ id: listing.id, item: listing.item }] },
        { result: [listing] },
      );

      await search("No readable listing");
      expect(api.error.value).toBe(
        "The trade site request failed (status 200).",
      );

      await search("No readable listing");
      expect(api.error.value).toBeNull();
      expect(rows()).toEqual([[listing.id, 1]]);
      expect(asked).toEqual(["search", "fetch", "fetch"]);
    });

    it("shows the others when one listing of a fetch cannot be read", async () => {
      const [first, second, third] = savedAnswers().slice(1);
      const ids = [first.id, second.id, third.id];
      answerTradeRequests(
        { id: "query", result: ids, total: 3 },
        { result: [first, { id: second.id, item: second.item }, third] },
      );

      await search("One unreadable listing");

      expect(api.error.value).toBeNull();
      expect(rows()).toEqual([
        [first.id, 1],
        [third.id, 1],
      ]);
      expect(mainLog()).toHaveLength(1);
    });
  });
});

function listingOf(id: string): PricingResult {
  return {
    id,
    listedAt: 0,
    relativeDate: "",
    priceAmount: 1,
    priceCurrency: "exalted",
    isMine: false,
    hasNote: true,
    isInstantBuyout: false,
    accountName: "Seller01#0001",
    accountStatus: "online",
    ign: "Seller01",
  };
}
