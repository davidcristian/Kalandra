import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { FakeSavedPrices } from "@specs/web/saved-prices/fake-saved-prices";
import {
  sentSamples,
  signIn,
} from "@specs/web/price-check/sharing/fake-trade-site";
import type { IpcEvent } from "@ipc/types";
import type { ReaderSettings } from "@/web/appraiser/reader-settings";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import { readListing, type StashListing } from "@/web/appraiser/stash-listings";
import type { StashPricer } from "@/web/appraiser/stash-pricer";
import {
  copyOf,
  FakeTradeSite,
  SAVED,
  type SavedResult,
} from "./fake-trade-site";

vi.mock("@/web/background/Leagues", async (importOriginal) => {
  const { computed, shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  const selected = computed(() => ({
    id: selectedId.value,
    realm: "pc-ggg",
    isPopular: true,
  }));
  return {
    ...(await importOriginal<object>()),
    useLeagues: () => ({ selectedId, selected }),
  };
});

const TAB = "kalandra";
const PACE = 15_000;
const RETRY = 30_000;
const INTERVAL = 10 * 60_000;
// The value of an Exalted Orb in Divine Orbs in the price file fixture
const EXALTED = 0.001846;

function saved(idStart: string): SavedResult {
  return present(SAVED.find((result) => result.id.startsWith(idStart)));
}

/** A listing of the tab with the item of a saved listing. */
function listing(id: string, from: SavedResult): StashListing {
  return present(readListing(copyOf(from, id, TAB)));
}

const HAMMER = saved("ed1e4577bc");
const MAUL = saved("00d17082eb");
const CROSSBOW = saved("288371ebfb");
const AMULET = saved("4ac2e3ccfc");
const LOGBOOK = saved("ae5ce7896b");
const BELT = saved("79aebac884");

/** A rune stack: the rune socketed in a saved listing, as the item of a listing of its own. */
function runeStack(id: string, size: number, typeLine = "Greater Iron Rune") {
  const staff = structuredClone(saved("2fa2f1ee71"));
  const [rune] = staff.item.socketedItems as Array<Record<string, unknown>>;
  const stack = { name: "Stack Size", values: [[`${size}/10`, 0]], type: 32 };
  const properties = [stack, ...(rune.properties as unknown[]).slice(1)];
  const item = { ...rune, id, stackSize: size, typeLine, baseType: typeLine };
  return listing(id, { ...staff, item: { ...item, properties } });
}

/** Offers of a saved listing from different sellers, the cheapest first, at the prices in Exalted Orbs given. */
function offers(prices: number[], prefix = "offer"): SavedResult[] {
  return prices.map((amount, idx) => {
    const offer = copyOf(HAMMER, `${prefix}-${idx}`, "Shop");
    offer.listing.account = { name: `Offer${idx}#000${idx}`, online: null };
    offer.listing.price = { type: "~b/o", amount, currency: "exalted" };
    return offer;
  });
}

/** The price file fixture with a price for the unique amulet and for a Greater Iron Rune. */
function priceFile(): string {
  const file = JSON.parse(
    fs.readFileSync(
      path.resolve(
        __dirname,
        "../../../../../services/prices/tests/fixtures/price_file.json",
      ),
      "utf8",
    ),
  );
  file.itemOverviews.push(
    {
      type: "UniqueAccessories",
      lines: [
        {
          name: "Revered Resin",
          variant: "Amber Amulet",
          primaryValue: 0.5,
          detailsId: "revered-resin",
          sparkline: { totalChange: 0, data: [] },
        },
      ],
    },
    {
      type: "Runes",
      lines: [
        {
          name: "Greater Iron Rune",
          primaryValue: 0.01,
          detailsId: "greater-iron-rune",
          sparkline: { totalChange: 0, data: [] },
        },
      ],
    },
  );
  return JSON.stringify(file);
}

describe("the stash pricer", () => {
  let site: FakeTradeSite;
  let file: string | null;
  let mainLog: string[];
  let app: {
    settings: ReaderSettings;
    listings: StashListing[];
    leagueId: string | undefined;
    priceCheckShown: boolean;
    readerChecking: boolean;
    usesSavedPrices: boolean;
  };
  let pricer: StashPricer;
  let main: FakeSavedPrices;

  beforeEach(async () => {
    vi.useFakeTimers();
    // The rate limiters, the price file and the game data are shared state of their modules, so each test imports new ones
    vi.resetModules();
    setupTests({
      accountName: "Seller05#0005",
      widgets: [
        priceCheckWidgetMock({
          apiLatencySeconds: 2,
          coreCurrency: "exalted",
          collapseListings: "app",
          activateStockFilter: false,
          searchStatRange: 10,
          defaultAllSelected: false,
          suggestedPrice: false,
        }),
      ],
    });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    // The test setup connects the parser to the modules it imported before the reset
    (await import("@/web/parser-settings")).connectParserSettings();
    (await import("@/web/background/TradeData")).connectTradeLists();
    const { init } = await import("@/assets/data");
    await init("en");
    site = new FakeTradeSite();
    file = priceFile();
    const { Host } = await import("@/web/background/IPC");
    const { PRICE_HOST } = await import("@/web/background/price-source");
    vi.mocked(Host.proxy).mockImplementation(async (url, init, sender) => {
      if (!String(url).startsWith(PRICE_HOST)) {
        return site.proxy(url, init, sender);
      }
      return file ? new Response(file) : new Response("", { status: 404 });
    });
    const { usePoeninja } = await import("@/web/background/Prices");
    const poeninja = usePoeninja();
    poeninja.queuePricesFetch();
    await vi.waitFor(() => expect(poeninja.xchgRate.value).toBeDefined());
    mainLog = [];
    vi.mocked(Host.sendEvent).mockClear();
    vi.mocked(Host.sendEvent).mockImplementation((event: IpcEvent) => {
      if (event.name === "CLIENT->MAIN::log-entry") {
        mainLog.push(`${event.payload.level} ${event.payload.message}`);
      }
    });
    app = {
      settings: {
        enabled: true,
        tabName: TAB,
        intervalMinutes: 10,
        searchPace: 40,
        searchBudget: 400,
        maxItems: 0,
      },
      listings: [],
      leagueId: "Standard",
      priceCheckShown: false,
      readerChecking: false,
      usesSavedPrices: false,
    };
    main = new FakeSavedPrices();
    vi.stubGlobal("window", { fetch: main.fetch });
    const { createStashPricer } = await import("@/web/appraiser/stash-pricer");
    pricer = createStashPricer({
      settings: () => app.settings,
      listings: () => app.listings,
      leagueId: () => app.leagueId,
      accountName: () => "Seller05#0005",
      priceCheckShown: () => app.priceCheckShown,
      readerChecking: () => app.readerChecking,
      usesSavedPrices: () => app.usesSavedPrices,
    });
  });

  afterEach(() => {
    pricer.stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Sets the listings of the tab, syncs the pricer and runs the timers for `ms`. */
  async function show(listings: StashListing[], ms = 0) {
    app.listings = listings;
    pricer.sync();
    await vi.advanceTimersByTimeAsync(ms);
  }

  function priceOf(id: string): ListingPrice | undefined {
    return pricer.state.prices.get(id);
  }

  function statuses(): Record<string, string> {
    return Object.fromEntries(
      [...pricer.state.prices].map(([id, price]) => [id, price.status]),
    );
  }

  it("prices a unique and a currency stack from the price file, with no trade request", async () => {
    await show([listing("amulet", AMULET), runeStack("runes", 7)]);

    expect(priceOf("amulet")).toEqual({
      status: "priced",
      value: 0.5,
      low: 0.5,
      high: 0.5,
      reliability: null,
      source: "price-file",
    });
    expect(priceOf("runes")).toMatchObject({ status: "priced", value: 0.07 });
    expect(site.searches).toEqual([]);
    expect(pricer.state).toMatchObject({
      status: "done",
      counts: { listings: 2, done: 2, priced: 2 },
    });
  });

  it("shares nothing, since nobody clicked for it", async () => {
    const { Host } = await import("@/web/background/IPC");
    signIn(Host);
    site.offers = offers(Array.from({ length: 12 }, (_, at) => 800 + at));
    await show([listing("hammer", HAMMER), listing("amulet", AMULET)], 60_000);

    expect(statuses()).toEqual({ hammer: "priced", amulet: "priced" });
    expect(sentSamples(Host)).toEqual([]);
  });

  it("sends its search and fetches as the appraiser", async () => {
    site.offers = offers(Array.from({ length: 12 }, (_, at) => 800 + at));
    await show([listing("hammer", HAMMER)], 60_000);

    expect(priceOf("hammer")?.status).toBe("priced");
    expect(site.senders).toEqual(["appraiser", "appraiser", "appraiser"]);
  });

  describe("with the prices of the user's account", () => {
    const FOUND = {
      kind: "estimate",
      value: 7,
      low: 6,
      high: 8,
      reliability: "high",
    } as const;
    const nameOf = (text: string) =>
      [...main.asked.flatMap(({ items }) => items)].find((item) =>
        item.includes(text),
      ) ?? "none";

    beforeEach(() => {
      app.usesSavedPrices = true;
      site.offers = offers([800, 800, 800, 800]);
    });

    /** Prices the hammer with a search, and starts again as after a restart of the app. */
    async function searchHammerAndRestart() {
      await show([listing("hammer", HAMMER)], PACE);
      pricer.stop();
      site.searches = [];
    }

    it("asks for all items at once, and searches only those without one", async () => {
      await searchHammerAndRestart();
      await show([listing("moved", HAMMER), listing("maul", MAUL)]);

      expect(main.asked.map(({ items }) => items.length)).toEqual([1, 2]);
      expect(priceOf("moved")).toMatchObject({ reliability: "low" });
      expect(site.searches).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(PACE);
      expect(statuses()).toEqual({ moved: "priced", maul: "priced" });
      expect(site.searches).toHaveLength(1);
      expect(main.prices.size).toBe(2);
      expect(main.asked).toHaveLength(2);
    });

    it("asks again once the user lets older ones count, and not for fewer hours", async () => {
      const { priceCheckConfig } = await import(
        "@/web/price-check/price-check-config"
      );
      const setHours = async (hours: number) => {
        priceCheckConfig().savedPriceHours = hours;
        await vi.advanceTimersByTimeAsync(RETRY);
      };
      app.priceCheckShown = true;
      priceCheckConfig().savedPriceHours = 24;
      await show([listing("hammer", HAMMER)]);
      await setHours(6);
      expect(main.asked.map(({ hours }) => hours)).toEqual([24]);

      main.prices.set(nameOf("Rarity: Rare"), FOUND);
      await setHours(168);
      await setHours(168);
      expect(main.asked.map(({ hours }) => hours)).toEqual([24, 168]);
      expect(statuses()).toEqual({ hammer: "priced" });
      expect(site.searches).toEqual([]);
    });

    it("shows them also while the searches wait", async () => {
      await searchHammerAndRestart();
      app.priceCheckShown = true;
      await show([listing("hammer", HAMMER), listing("maul", MAUL)]);

      expect(statuses()).toEqual({ hammer: "priced", maul: "queued" });
      expect(pricer.state.status).toBe("price-check-open");
      expect(site.searches).toEqual([]);
    });

    it("asks for none of an item that the price file prices", async () => {
      await show([listing("amulet", AMULET), runeStack("runes", 7)], PACE);
      expect(main.asked).toEqual([]);
      expect(main.prices.size).toBe(0);
    });

    it("names an item as the website does, with the changed settings", async () => {
      await show([listing("hammer", HAMMER)]);
      expect(JSON.parse(nameOf("Rarity: Rare"))).toEqual([
        "Standard",
        expect.stringMatching(/^Item Class: .*\nRarity: Rare\n/),
        [["collapseListings", "app"]],
      ]);
    });

    it("goes on with searches when the website does not help", async () => {
      main.isDown = true;
      await show([listing("hammer", HAMMER)], PACE);
      expect(priceOf("hammer")?.status).toBe("priced");
      expect(site.searches).toHaveLength(1);
    });

    it("drops an answer that comes after the pricer stopped", async () => {
      let release = () => {};
      main.hold = new Promise((resolve) => (release = resolve));
      await show([listing("hammer", HAMMER)]);
      main.prices.set(nameOf("Rarity: Rare"), FOUND);
      pricer.stop();
      release();
      await vi.advanceTimersByTimeAsync(PACE);
      expect(statuses()).toEqual({});
      expect(site.searches).toEqual([]);
    });

    it("drops an answer for the league before", async () => {
      let release = () => {};
      main.hold = new Promise((resolve) => (release = resolve));
      await show([listing("hammer", HAMMER)]);
      main.prices.set(nameOf("Rarity: Rare"), FOUND);
      pricer.stop();
      app.leagueId = "Hardcore";
      await show([listing("hammer", HAMMER)]);
      release();
      await vi.advanceTimersByTimeAsync(PACE);
      expect(main.asked).toHaveLength(2);
      expect(site.searches).toHaveLength(1);
      expect(priceOf("hammer")).toMatchObject({ reliability: "low" });
    });

    it("prices a listing that came while it asked", async () => {
      let release = () => {};
      main.hold = new Promise((resolve) => (release = resolve));
      await show([listing("hammer", HAMMER)]);
      await show([listing("maul", MAUL), listing("hammer", HAMMER)]);
      expect(main.asked).toHaveLength(1);
      release();
      await vi.advanceTimersByTimeAsync(2 * PACE);
      expect(statuses()).toEqual({ maul: "priced", hammer: "priced" });
    });

    it("neither asks nor saves while they are off", async () => {
      app.usesSavedPrices = false;
      await show([listing("hammer", HAMMER)], PACE);
      expect(priceOf("hammer")?.status).toBe("priced");
      expect([main.asked, main.prices.size]).toEqual([[], 0]);
    });
  });

  describe("a unique with high rolls", () => {
    /** The saved amulet, whose Strength is the best, with the best flask roll too. */
    function bestAmulet() {
      const amulet = structuredClone(AMULET);
      const [life, , charges] = amulet.item.explicitMods as string[];
      const recovery = "30% increased [Flask] Life Recovery rate";
      amulet.item.explicitMods = [life, recovery, charges];
      return listing("amulet", amulet);
    }

    it("is compared with others that have such rolls", async () => {
      site.offers = offers([800, 800, 800, 800]);
      await show([bestAmulet()]);

      const body = JSON.stringify(site.searches[0].body);
      expect(body).toContain(
        '"id":"explicit.stat_51994685","value":{"min":30},"disabled":false',
      );
      expect(body).toContain(
        '"id":"explicit.stat_1102738251","value":{"min":0.22},"disabled":true',
      );
      const price = present(priceOf("amulet"));
      expect(price).toMatchObject({ status: "priced", source: "listings" });
      if (price.status !== "priced") throw new Error("Not priced");
      expect(price.value).toBeCloseTo(800 * EXALTED);
      expect(price.isAtLeast).toBeUndefined();
    });

    it("keeps the price of the file, as the least it is worth, when too few are listed", async () => {
      site.offers = offers([800]);
      await show([bestAmulet()]);

      expect(site.searches).toHaveLength(1);
      expect(priceOf("amulet")).toMatchObject({
        status: "priced",
        value: 0.5,
        source: "price-file",
        isAtLeast: true,
      });
    });
  });

  it("searches a rare with the default filters and its valuable stats, and suggests a price from the 20 cheapest", async () => {
    site.offers = offers([
      10, 11, 12, 13, 14, 15, 16, 17, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39,
      40, 41, 42, 43,
    ]);

    await show([listing("hammer", HAMMER)]);

    expect(site.searches).toHaveLength(1);
    expect(site.searches[0].url).toBe(
      "www.pathofexile.com/api/trade2/search/Standard",
    );
    const body = JSON.stringify(site.searches[0].body);
    // The Critical Damage Bonus of the hammer is tier 5, which the default filters leave off without the value list
    expect(body).toContain(
      '"id":"explicit.stat_2694482655","value":{"min":12},"disabled":false',
    );
    expect(site.fetches.map((fetch) => fetch.length)).toEqual([10, 10]);
    const price = present(priceOf("hammer"));
    expect(price).toMatchObject({
      status: "priced",
      reliability: "medium",
      source: "listings",
    });
    if (price.status !== "priced") throw new Error("Not priced");
    // The 20 are of the same age: the 5th is the price, in a range from the 2nd to the 10th
    expect(price.value).toBeCloseTo(14 * EXALTED);
    expect(price.low).toBeCloseTo(11 * EXALTED);
    expect(price.high).toBeCloseTo(31 * EXALTED);
  });

  it("rates a price from a search with thousands of matches as medium reliable at most", async () => {
    site.offers = offers(Array.from({ length: 20 }, () => 10));

    await show([listing("few", HAMMER)]);
    site.offersTotal = 10000;
    await show([listing("few", HAMMER), listing("many", MAUL)], PACE);

    expect(priceOf("few")).toMatchObject({ reliability: "high" });
    expect(priceOf("many")).toMatchObject({ reliability: "medium" });
  });

  it("searches an item again without the answers that the price check keeps", async () => {
    site.offers = offers([10, 10, 10, 10, 10, 10, 10, 10]);
    const { searchPrice } = await import("@/web/stash-prices/price-item");
    const { listingItem } = await import("@/web/appraiser/item-text");
    const item = listingItem(listing("hammer", HAMMER).raw)._unsafeUnwrap();
    const search = async (isAgain: boolean) => {
      const searching = searchPrice(item, {
        league: "Standard",
        accountName: "",
        sender: "appraiser",
        holdFetch: async () => null,
        isAgain,
      });
      await vi.advanceTimersByTimeAsync(PACE);
      await searching;
    };
    // The first fetch with a currency drops what the price check kept before
    await search(false);
    await search(false);
    const [searches, fetches] = [site.searches.length, site.fetches.length];
    await search(false);
    expect(site.searches).toHaveLength(searches);

    await search(true);
    expect(site.searches).toHaveLength(searches + 1);
    expect(site.fetches).toHaveLength(fetches + 1);
  });

  it("prices the newest listing first and sends at most one search every 15 seconds", async () => {
    site.offers = offers([10, 10, 10, 10, 10, 10, 10, 10]);
    await show([
      listing("a", HAMMER),
      listing("b", MAUL),
      listing("c", CROSSBOW),
    ]);

    expect(site.searches).toHaveLength(1);
    expect(statuses()).toEqual({ a: "priced", b: "queued", c: "queued" });
    expect(pricer.state).toMatchObject({
      status: "waiting",
      nextSearchAt: Date.now() + PACE,
    });

    await vi.advanceTimersByTimeAsync(PACE - 1);
    expect(site.searches).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(statuses()).toEqual({ a: "priced", b: "priced", c: "queued" });
    await vi.advanceTimersByTimeAsync(PACE);
    expect(site.searches).toHaveLength(3);
    expect(pricer.state.status).toBe("done");
  });

  it("sends one search in 7.5 seconds with the limits of a sign-in, and fewer at a lower setting", async () => {
    site.searchLimits = "8:10:60,15:60:120,60:300:1800,600:21600:3600";
    site.offers = offers([10, 10, 10, 10]);
    await show(
      [listing("a", HAMMER), listing("b", MAUL), listing("c", CROSSBOW)],
      7499,
    );
    expect(site.searches).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(site.searches).toHaveLength(2);

    app.settings.searchPace = 5;
    await vi.advanceTimersByTimeAsync(59_999);
    expect(site.searches).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(site.searches).toHaveLength(3);
  });

  it("marks too few listings, an unreadable item, and an item sold only in bulk that the price file does not price", async () => {
    site.offers = offers([10, 11]);

    await show([
      listing("hammer", HAMMER),
      listing("logbook", LOGBOOK),
      runeStack("runes", 3, "Lesser Iron Rune"),
    ]);

    expect(priceOf("hammer")).toEqual({ status: "too-few" });
    expect(priceOf("logbook")).toEqual({
      status: "cannot-read",
      reason: "stash_prices.unreadable",
    });
    expect(priceOf("runes")).toEqual({
      status: "cannot-read",
      reason: "stash_prices.no_estimate",
    });
    expect(site.searches).toHaveLength(1);
    expect(pricer.state.counts).toMatchObject({
      done: 3,
      tooFew: 1,
      cannotRead: 2,
    });
  });

  it("marks a listing whose filters cannot be built as unreadable, and prices the others", async () => {
    // Without the price check's settings, no filters can be built
    const { AppConfig } = await import("@/web/Config");
    const config = AppConfig();
    const widgets = config.widgets;
    config.widgets = [];

    await show([listing("belt", BELT), listing("amulet", AMULET)]);
    config.widgets = widgets;

    expect(priceOf("belt")).toEqual({
      status: "cannot-read",
      reason: "stash_prices.unreadable",
    });
    expect(priceOf("amulet")).toMatchObject({ status: "priced" });
    expect(site.searches).toEqual([]);
  });

  it.each([
    ["the price check is shown", "price-check-open"],
    ["the reader checks the tab", "reading"],
  ] as const)(
    "sends no search while %s, and tries again 30 seconds later",
    async (_, status) => {
      site.offers = offers([10, 10, 10]);
      if (status === "reading") app.readerChecking = true;
      else app.priceCheckShown = true;

      await show([listing("hammer", HAMMER)]);
      expect(pricer.state).toMatchObject({
        status,
        nextSearchAt: Date.now() + RETRY,
      });

      app.readerChecking = false;
      app.priceCheckShown = false;
      await vi.advanceTimersByTimeAsync(RETRY);
      expect(site.searches).toHaveLength(1);
    },
  );

  it("sends no search while a fetch waits in the limiters, or while a restriction holds the searches", async () => {
    site.offers = offers([10, 10, 10]);
    const common = await import("@/web/price-check/trade/common");
    const [fetchLimiter] = common.RATE_LIMIT_RULES.FETCH;
    void fetchLimiter.wait();
    const queued = fetchLimiter.wait();

    await show([listing("hammer", HAMMER)]);
    expect(pricer.state.status).toBe("busy");

    for (const limiter of common.RATE_LIMIT_RULES.SEARCH) limiter.restrict(60);
    await vi.advanceTimersByTimeAsync(RETRY);
    await queued;
    expect(pricer.state).toMatchObject({
      status: "rate-limited",
      nextSearchAt: Date.now() + RETRY,
    });

    await vi.advanceTimersByTimeAsync(RETRY);
    expect(site.searches).toHaveLength(1);
  });

  it("stops at the budget less the searches the reader needs in 6 hours", async () => {
    site.offers = offers([10, 10, 10]);
    site.searchesIn6Hours = 364;
    await show([listing("a", HAMMER), listing("b", MAUL)], PACE);

    expect(site.searches).toHaveLength(1);
    expect(pricer.state).toMatchObject({
      status: "budget-reached",
      nextSearchAt: Date.now() + INTERVAL,
    });

    app.settings.searchBudget = 401;
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(site.searches).toHaveLength(2);
  });

  it("leaves more searches to a reader that checks every 5 minutes", async () => {
    site.offers = offers([10, 10, 10]);
    site.searchesIn6Hours = 328;
    app.settings.intervalMinutes = 5;

    await show([listing("a", HAMMER), listing("b", MAUL)], PACE);

    expect(site.searches).toHaveLength(1);
    expect(pricer.state.status).toBe("budget-reached");
  });

  it("stops on a trade error, and tries again after the interval, the failed listing after the queued ones", async () => {
    site.offers = offers([10, 10, 10]);
    site.failure = {
      status: 429,
      body: JSON.stringify({
        error: { code: 3, message: "Rate limit exceeded" },
      }),
      headers: { "retry-after": "60" },
    };

    await show([listing("a", HAMMER), listing("b", MAUL)], INTERVAL - 1);
    expect(priceOf("a")).toEqual({
      status: "failed",
      message: "Rate limit exceeded",
    });
    expect(pricer.state).toMatchObject({
      status: "error",
      error: "Rate limit exceeded",
    });
    expect(site.searches).toHaveLength(1);
    expect(mainLog).toEqual([
      "warn [appraiser] Pricing a listing failed: Rate limit exceeded",
    ]);

    // A new listing during the wait is queued, and waits too
    await show([...app.listings, listing("c", CROSSBOW)]);
    expect(site.searches).toHaveLength(1);
    expect(pricer.state.nextSearchAt).toBe(Date.now() + 1);

    site.failure = null;
    await vi.advanceTimersByTimeAsync(1);
    expect(statuses()).toEqual({ a: "failed", b: "priced", c: "queued" });
    await vi.advanceTimersByTimeAsync(2 * PACE);
    expect(statuses()).toEqual({ a: "priced", b: "priced", c: "priced" });
    expect(pricer.state.error).toBeNull();
  });

  it("tries again after a day when the saved interval is longer than a timer can wait", async () => {
    app.settings.intervalMinutes = 35_792;
    site.failure = { status: 400, body: "{}" };
    const day = 24 * 60 * 60_000;

    await show([listing("a", HAMMER)], day - 1);
    expect(priceOf("a")?.status).toBe("failed");
    expect(site.searches).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(site.searches).toHaveLength(2);
  });

  it("tries again a minute after a request without an answer, and waits longer after each further one, up to the interval", async () => {
    site.offers = offers([10, 10, 10]);
    // What main answers when the browser or the connection gives no answer
    site.failure = { status: 502, body: "{}" };
    await show([listing("a", HAMMER), listing("b", MAUL)]);

    for (const [at, minutes] of [1, 2, 4, 8, 10, 10].entries()) {
      expect(site.searches).toHaveLength(at + 1);
      expect(pricer.state.status).toBe("error");
      expect(pricer.state.nextSearchAt).toBe(Date.now() + minutes * 60_000);
      await vi.advanceTimersByTimeAsync(minutes * 60_000 - 1);
      expect(site.searches).toHaveLength(at + 1);
      await vi.advanceTimersByTimeAsync(1);
    }

    site.failure = null;
    await vi.advanceTimersByTimeAsync(INTERVAL + 2 * PACE);
    expect(statuses()).toEqual({ a: "priced", b: "priced" });

    site.failure = { status: 502, body: "{}" };
    await show([...app.listings, listing("c", CROSSBOW)], 2 * PACE);
    expect(priceOf("c")?.status).toBe("failed");
    expect(pricer.state.nextSearchAt).toBeLessThanOrEqual(Date.now() + 60_000);
  });

  it("takes a refused search as a block of these searches", async () => {
    const { queueBlocks } = await import("@/web/appraiser/queue-block");
    site.failure = { status: 403, body: "<html></html>" };
    await show([listing("a", HAMMER)], PACE);

    expect(priceOf("a")?.status).toBe("failed");
    expect(queueBlocks.value).toBe(1);
  });

  it("takes a search that main did not forward as no block", async () => {
    const { queueBlocks } = await import("@/web/appraiser/queue-block");
    site.failure = {
      status: 403,
      body: "",
      headers: { "x-kalandra-not-sent": "refused" },
    };
    await show([listing("a", HAMMER)], PACE);

    expect(priceOf("a")).toEqual({
      status: "failed",
      message: "The trade site request failed (status 403).",
    });
    expect(queueBlocks.value).toBe(0);
  });

  it("puts a listing back when the price check holds its fetches too long, and fetches it later", async () => {
    site.offers = offers(Array.from({ length: 15 }, () => 10));
    await show([listing("a", HAMMER), listing("b", MAUL)]);
    site.offers = offers(
      Array.from({ length: 15 }, () => 10),
      "other",
    );
    site.afterFetch = () => {
      app.priceCheckShown = true;
      site.afterFetch = null;
    };

    await vi.advanceTimersByTimeAsync(PACE + RETRY);
    expect(priceOf("b")).toEqual({ status: "queued" });
    expect(pricer.state.status).toBe("price-check-open");
    expect(site.fetches).toHaveLength(3);

    app.priceCheckShown = false;
    await vi.advanceTimersByTimeAsync(RETRY);
    expect(priceOf("b")).toMatchObject({ status: "priced" });
    // The second search of the listing is an answer of the price check's cache
    expect(site.searches).toHaveLength(2);
    expect(site.fetches).toHaveLength(4);
  });

  it("keeps the price of a listing that stays, forgets those that leave, and queues a new one", async () => {
    site.offers = offers([10, 10, 10]);
    await show([
      listing("a", HAMMER),
      listing("b", CROSSBOW),
      listing("x", AMULET),
    ]);
    expect(statuses()).toEqual({ a: "priced", b: "queued", x: "priced" });

    await show([listing("c", MAUL), listing("a", HAMMER)], PACE);

    expect(statuses()).toEqual({ c: "priced", a: "priced" });
    expect(site.searches).toHaveLength(2);
    expect(pricer.state.status).toBe("done");
  });

  it("stops and forgets every price when it is turned off, also during a search", async () => {
    site.offers = offers([10, 10, 10]);
    site.afterFetch = () => {
      app.settings.enabled = false;
      pricer.sync();
    };

    await show([listing("a", HAMMER)], PACE);

    expect(pricer.state).toMatchObject({
      status: "off",
      counts: { listings: 0 },
    });
    expect(site.fetches).toHaveLength(1);
  });

  it("waits for the league and for the price file", async () => {
    app.leagueId = undefined;
    await show([listing("a", HAMMER)]);
    expect(pricer.state.status).toBe("no-league");

    // A league change loads the price file of the new league, which this one does not have
    file = null;
    const { useLeagues } = await import("@/web/background/Leagues");
    useLeagues().selectedId.value = "Hardcore";
    app.leagueId = "Hardcore";
    await vi.advanceTimersByTimeAsync(RETRY);
    expect(pricer.state.status).toBe("no-prices");
    expect(site.searches).toEqual([]);
  });
});
