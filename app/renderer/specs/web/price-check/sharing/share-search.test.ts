import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestFilters, createTestItem } from "@specs/helper";
import { RareItem, WandRareItem } from "@specs/Parser/items";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { SIGNED_OUT } from "@ipc/account";
import type { SampleListing } from "@ipc/price-sample";
import { init } from "@/assets/data";
import { parseClipboard, type ParsedItem } from "@/parser";
import { Host } from "@/web/background/IPC";
import type * as Leagues from "@/web/background/Leagues";
import {
  type PricedListing,
  suggestPrice,
} from "@/web/price-check/trade/suggested-price";
import { usePoeninja } from "@/web/background/Prices";
import { useTradeApi } from "@/web/price-check/trade/trade-api";
import { shareFinished } from "@/web/price-check/sharing/share-search";
import { searchPrice } from "@/web/stash-prices/price-item";
import { settle } from "../../held-requests";
import {
  openTradeSite,
  savedListings,
  sentSamples,
  signIn,
} from "./fake-trade-site";

vi.mock("@/web/background/Leagues", async (importOriginal) => {
  const { shallowRef } = await import("vue");
  const selected = shallowRef({
    id: "Standard",
    realm: "pc-ggg",
    isPopular: true,
  });
  return {
    ...(await importOriginal<typeof Leagues>()),
    useLeagues: () => ({ selectedId: shallowRef("Standard"), selected }),
  };
});

type Loaded = Extract<SampleListing, { is: "loaded" }>;

/** A new league for each test, since a search with the same body and league is answered from memory. */
let league = "";
let tests = 0;
let item: ParsedItem;

const search = async (api = useTradeApi(), filters = {}) => {
  await api.search(createTestFilters({ league, ...filters }), [], item);
  return api;
};

beforeEach(async () => {
  setupTests({
    accountName: "Seller04#0004",
    widgets: [
      priceCheckWidgetMock({ coreCurrency: "exalted", suggestedPrice: true }),
    ],
  });
  await init("en");
  signIn();
  tests += 1;
  league = `League ${tests}`;
  item = parseClipboard(RareItem.rawText)._unsafeUnwrap();
});

afterEach(() => {
  vi.mocked(Host.proxy).mockReset();
  Host.account.value = SIGNED_OUT;
});

/** The trade site's names of the currencies in the saved answers. */
const CURRENCIES = {
  alch: "Orb of Alchemy",
  exalted: "Exalted Orb",
  regal: "Regal Orb",
  transmute: "Orb of Transmutation",
  vaal: "Vaal Orb",
};

/** Returns what each currency is worth in Divine Orbs, which the price history has for each hour. */
function currentRates(): Record<string, number> {
  const { findPriceByQuery } = usePoeninja();
  const rates: Record<string, number> = { divine: 1 };
  for (const [id, name] of Object.entries(CURRENCIES)) {
    const found = findPriceByQuery({ ns: "ITEM", name });
    if (found) rates[id] = found.primaryValue;
  }
  return rates;
}

describe("what a sample has", () => {
  /** Makes the listings of a price check from its sample alone, as a training does. */
  function rebuilt(
    listings: SampleListing[],
    rates: Record<string, number>,
  ): PricedListing[] {
    return listings
      .filter((listing): listing is Loaded => listing.is === "loaded")
      .map(({ seller, listing }) => {
        const { price, indexed, fee } = listing as {
          price?: { amount: number; currency: string };
          indexed: string;
          fee?: number;
        };
        // A currency without a rate has no value, as in the window
        const rate = price && rates[price.currency];
        return {
          priceDivines: rate && price.amount * rate,
          accountName: String(seller),
          isMine: false,
          isInstantBuyout: fee != null,
          listedAt: Date.parse(indexed),
        };
      });
  }

  it("is enough to compute the estimate again", async () => {
    const site = openTradeSite();
    await site.loadPrices();
    site.ended.add(site.listings[5].id);
    const priced = await searchPrice(item, {
      league,
      accountName: "Seller04#0004",
      onFinished: shareFinished(item, league, "stash"),
      holdFetch: async () => await Promise.resolve(null),
    });

    const [sample] = sentSamples();
    const listings = rebuilt(sample.listings, currentRates());
    const sent = site.listings
      .slice(0, 20)
      .filter((_, at) => ![3, 5].includes(at));
    expect(
      listings.map(({ listedAt, isInstantBuyout }) => ({
        listedAt,
        isInstantBuyout,
      })),
    ).toEqual(
      sent.map(({ listing }) => ({
        listedAt: Date.parse(listing.indexed),
        isInstantBuyout: listing.fee !== undefined,
      })),
    );
    expect(listings.some(({ isInstantBuyout }) => isInstantBuyout)).toBe(true);
    const { price, low, high, reliability } = present(
      suggestPrice(listings, sample.total),
    );
    expect(priced).toMatchObject({
      status: "priced",
      value: expect.closeTo(price),
      low: expect.closeTo(low),
      high: expect.closeTo(high),
      reliability,
    });
  });

  it("says which found listings are gone, the user's own or not asked for", async () => {
    const site = openTradeSite();
    site.ended.add(site.listings[5].id);

    await search();

    const [sample] = sentSamples();
    expect(sample).toMatchObject({
      source: "price-check",
      total: 4321,
      inexact: true,
      league,
    });
    expect(sample.found).toEqual(site.listings.map(({ id }) => id));
    expect(sample.listings).toHaveLength(20);
    expect(sample.listings[3]).toEqual({ at: 3, is: "own" });
    expect(sample.listings[5]).toEqual({ at: 5, is: "missing" });
  });

  it("numbers the sellers, and names none", async () => {
    const listings = savedListings().slice(0, 20);
    for (const [at, { item, listing }] of listings.entries()) {
      Object.assign(item, {
        id: "Secret item",
        note: "Secret note",
        forum_note: "Secret forum note",
        flavourTextNote: "Secret text on the item",
      });
      Object.assign(listing, {
        account: {
          name: `Secret seller ${at % 2}`,
          lastCharacterName: "Secret character",
          online: at === 0 ? { league: "Secret league", status: "afk" } : {},
        },
        stash: { name: "Secret tab", x: 1, y: 2 },
        hideout_token: "Secret token",
        whisper: "Secret whisper",
        whisper_token: "Secret whisper token",
      });
    }
    openTradeSite(listings);

    await search();

    const [sample] = sentSamples();
    expect(JSON.stringify(sample)).not.toContain("Secret");
    const loaded = sample.listings as Loaded[];
    expect(loaded.map(({ seller }) => seller)).toEqual(
      listings.map((_, at) => (at % 2) + 1),
    );
    expect(loaded.slice(0, 2).map(({ status }) => status)).toEqual([
      "away",
      "online",
    ]);
  });

  it("has every field of the saved answers, but for those that are left out by name", async () => {
    const listings = savedListings();
    for (const part of [listings.slice(0, 20), listings.slice(3)]) {
      openTradeSite(part);
      await search();
      league += " again";
      const [sample] = sentSamples();
      expect(sample.unknown).toEqual([]);
    }
  });

  it("has what the site documents or sends and no saved answer has", async () => {
    const [first] = savedListings();
    const mod = { description: "+1", domain: "item", image: "Suffix01" };
    const skill = {
      name: "Grants Skill",
      values: [],
      hash: "7",
      domain: "gem",
    };
    const kept = {
      forgemarked: true,
      mutated: true,
      isRelic: true,
      foilVariation: 3,
      veiledMods: [mod],
      grantedSkills: [skill],
      incubatedItem: { name: "Egg", level: 5, progress: 1, total: 9 },
    };
    const line = { name: "Level", values: [] };
    const left = { gemBackground: "a.png", weaponRequirements: [line] };
    Object.assign(first.item, kept, left);
    openTradeSite([first]);

    await search();

    const [sample] = sentSamples();
    const [{ item: sent }] = sample.listings as Loaded[];
    expect(sample.unknown).toEqual([]);
    expect(sent).toMatchObject(kept);
    expect(sent).not.toHaveProperty("gemBackground");
    expect(sent).not.toHaveProperty("weaponRequirements");
  });

  it("names a new field of the site without its value", async () => {
    const listings = savedListings().slice(0, 3);
    Object.assign(listings[0].item, { shape: { owner: "Secret" } });
    Object.assign(listings[1].listing, { "a name with spaces": "Secret" });
    Object.assign(present(listings[2].listing.price), {
      amount: { of: "Secret" },
    });
    openTradeSite(listings);

    await search();

    const [sample] = sentSamples();
    expect(sample.unknown).toEqual([
      "result.item.shape",
      "result.listing.?",
      "result.listing.price.amount",
    ]);
    expect(JSON.stringify(sample)).not.toContain("Secret");
  });

  it("has the search as it was sent, and the time since the site answered", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const start = Date.now();
      const site = openTradeSite();
      site.onFetch = () => vi.setSystemTime(start + 7000);

      await search(useTradeApi(), { currency: "exalted" });

      const [sample] = sentSamples();
      expect(sample.age).toBe(7000);
      expect((sample.listings[0] as Loaded).age).toBe(0);
      expect(sample.request).toEqual(site.searched);
      expect(JSON.stringify(sample.request)).toContain("exalted");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the priced item in a sample", () => {
  it("has its modifiers with their rolls and tiers", async () => {
    openTradeSite();

    await search();

    const [sample] = sentSamples();
    expect(sample.item).toMatchObject({
      name: item.info.refName,
      kind: "ITEM",
      rarity: "Rare",
      itemLevel: item.itemLevel,
      category: item.category,
      isCorrupted: false,
    });
    expect(sample.item.modifiers).toHaveLength(item.newMods.length);
    const [{ info, stats }] = item.newMods;
    expect(sample.item.modifiers[0]).toMatchObject({
      type: info.type,
      tier: info.tier,
      stats: [
        {
          ref: stats[0].stat.ref,
          value: stats[0].roll?.value,
          min: stats[0].roll?.min,
          max: stats[0].roll?.max,
        },
      ],
    });
  });

  it("has neither the user's note nor the copied text", async () => {
    item = parseClipboard(WandRareItem.rawText)._unsafeUnwrap();
    expect(item.note).toBe("~b/o 5 exalted");
    openTradeSite();

    await search();

    const text = JSON.stringify(sentSamples()[0].item);
    expect(text).not.toContain("~b/o");
    expect(text).not.toContain("Item Class");
  });

  it("is the item at the start of the search, not one that the user changed since", async () => {
    const site = openTradeSite();
    const answer = Promise.withResolvers<void>();
    site.searchWait = answer.promise;
    item.quality = 7;
    const running = search();
    await settle();
    item.quality = 20;
    answer.resolve();
    await running;

    expect(sentSamples()[0].item.quality).toBe(7);
  });
});

describe("a price that needs no window", () => {
  const price = async (holdFetch = async (): Promise<"busy" | null> => null) =>
    await searchPrice(item, {
      league,
      accountName: "Seller04#0004",
      onFinished: shareFinished(item, league, "stash"),
      holdFetch,
    });

  it("becomes a sample with what asked for it, without a request more", async () => {
    signIn(Host, false);
    const before = openTradeSite();
    await price();
    expect(sentSamples()).toEqual([]);

    signIn();
    const site = openTradeSite();
    site.ended.add(site.listings[5].id);
    league += " again";
    await price();

    const [sample, ...others] = sentSamples();
    expect(others).toEqual([]);
    expect(sample).toMatchObject({ source: "stash", total: 4321, league });
    expect(sample.request).toEqual(site.searched);
    expect(sample.item.name).toBe(item.info.refName);
    expect(sample.listings.map(({ is }) => is)).toEqual(
      site.listings
        .slice(0, 20)
        .map((_, at) => ({ 3: "own", 5: "missing" })[at] ?? "loaded"),
    );
    expect(site.asked).toHaveLength(before.asked.length);
  });

  it("becomes one sample, the first with the item, after a wait for the listings", async () => {
    const site = openTradeSite();
    expect(await price(async () => "busy")).toBe("busy");
    expect(sentSamples()).toEqual([]);

    await price();
    expect(site.asked).toHaveLength(3);
    const samples = sentSamples();
    expect(samples).toHaveLength(1);
    expect(samples[0].search).toBe(1);
  });

  it("keeps its price when the sample fails", async () => {
    await openTradeSite().loadPrices();
    vi.mocked(Host.sendEvent).mockImplementationOnce(() => {
      throw new Error("The message is too long");
    });
    expect(await price()).toMatchObject({ status: "priced" });
  });
});

describe("which price checks become samples", () => {
  it("is each finished one, without a request more", async () => {
    signIn(Host, false);
    const before = openTradeSite();
    await search();
    expect(sentSamples()).toEqual([]);

    signIn();
    const { asked } = openTradeSite();
    league += " again";
    await search();

    expect(sentSamples()).toHaveLength(1);
    expect(asked).toHaveLength(3);
    const kinds = (requests: string[]) =>
      requests.map((request) => request.split("/")[0]);
    expect(kinds(asked)).toEqual(kinds(before.asked));
  });

  it("is none without a sign-in, and before the website answered", async () => {
    openTradeSite();
    for (const state of [
      SIGNED_OUT,
      { status: "waiting" },
      { status: "signed-in", account: null },
    ] as const) {
      Host.account.value = state;
      league += " again";
      await search();
    }
    expect(sentSamples()).toEqual([]);
  });

  it("is none in a private league", async () => {
    openTradeSite();
    league = "Friends (PL12345)";
    await search();
    expect(sentSamples()).toEqual([]);
  });

  it("is one for a search that is answered from memory the second time", async () => {
    const site = openTradeSite();
    await search();
    await search();
    expect(site.asked).toHaveLength(3);
    expect(sentSamples()).toHaveLength(1);
  });

  it("is none for a search that failed or that a newer one replaced", async () => {
    const site = openTradeSite();
    site.failsFetches = true;
    const api = await search();
    expect(api.error.value).not.toBeNull();
    expect(sentSamples()).toEqual([]);

    site.failsFetches = false;
    const answer = Promise.withResolvers<void>();
    site.fetchWait = answer.promise;
    const replaced = search(api, { listed: "1day" });
    await settle();
    const newer = search(api, { listed: "1week" });
    answer.resolve();
    await Promise.all([replaced, newer]);

    const samples = sentSamples();
    expect(samples).toHaveLength(1);
    expect(JSON.stringify(samples[0].request)).toContain("1week");
  });

  it("counts the searches with one item, and gives each item a code of its own", async () => {
    openTradeSite();
    await search();
    await search(useTradeApi(), { listed: "1day" });
    item = createTestItem();
    await search(useTradeApi(), { listed: "3days" });

    const samples = sentSamples();
    expect(samples.map((sample) => sample.search)).toEqual([1, 2, 1]);
    expect(samples[1].check).toBe(samples[0].check);
    expect(samples[2].check).not.toBe(samples[0].check);
    expect(new Set(samples.map(({ id }) => id)).size).toBe(3);
  });

  it("leaves the price check as it is when a sample fails", async () => {
    openTradeSite();
    vi.mocked(Host.sendEvent).mockImplementationOnce(() => {
      throw new Error("The message is too long");
    });

    const api = await search();

    expect(api.error.value).toBeNull();
    expect(api.groupedResults.value).toHaveLength(19);
    expect(vi.mocked(Host.sendEvent)).toHaveBeenLastCalledWith({
      name: "CLIENT->MAIN::log-entry",
      payload: {
        level: "error",
        message: "Cannot share a price check: Error: The message is too long",
      },
    });
  });
});
