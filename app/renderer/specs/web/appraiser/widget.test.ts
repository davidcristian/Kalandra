import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import {
  priceCheckWidgetMock,
  setupFetchMock,
  setupTests,
} from "@specs/vitest.setup";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import { countPrices, type PricerState } from "@/web/appraiser/pricer-state";
import { readListing } from "@/web/appraiser/stash-listings";
import type { ReaderState } from "@/web/appraiser/stash-reader";
import type * as UseStashReader from "@/web/appraiser/use-stash-reader";
import { appraiserDefault, type AppraiserWidget } from "@/web/appraiser/widget";
import { stashPricesDefault } from "@/web/stash-prices/widget";
import { copyOf, FakeTradeSite, SAVED } from "./fake-trade-site";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

vi.mock("@/web/background/Leagues", async () => {
  const { computed, shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  // Not popular, so no test loads a price file
  const selected = computed(() => ({
    id: selectedId.value,
    realm: "pc-ggg",
    isPopular: false,
  }));
  return { useLeagues: () => ({ selectedId, selected }) };
});

const STASH_PRICES = { ...stashPricesDefault(), wmId: 3, enabled: true };

function widgetWith(settings: Partial<AppraiserWidget>): AppraiserWidget {
  return { ...appraiserDefault(), wmId: 4, ...settings };
}

describe("the appraiser widget", () => {
  let site: FakeTradeSite;
  let useStashReader: typeof UseStashReader.useStashReader;
  let useServerSwitch: typeof UseStashReader.useServerSwitch;

  /** Sets the test config with the widget's settings and the price check's. */
  function setup(
    settings: Partial<AppraiserWidget>,
    priceCheck: Partial<PriceCheckWidget> = {},
  ) {
    setupTests({
      accountName: "Seller05#0005",
      widgets: [
        priceCheckWidgetMock({ apiLatencySeconds: 2, ...priceCheck }),
        STASH_PRICES,
        widgetWith(settings),
      ],
    });
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    // The reader and the rate limiters are shared state of their modules, so each test imports new ones
    vi.resetModules();
    site = new FakeTradeSite();
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(site.proxy);
    ({ useServerSwitch, useStashReader } = await import(
      "@/web/appraiser/use-stash-reader"
    ));
    await useServerSwitch().check();
  });

  afterEach(() => {
    useStashReader().stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("reads the tab with the widget's settings, the account name and the league", async () => {
    setup({ enabled: true, tabName: "5" });

    await useStashReader().checkNow();

    expect(site.searches.map((search) => search.url)).toEqual([
      "www.pathofexile.com/api/trade2/search/Standard",
    ]);
    expect(JSON.stringify(site.searches[0].body)).toContain(
      '"account":{"input":"Seller05#0005"}',
    );
    expect(useStashReader().state.listings).toHaveLength(3);
  });

  it("prices the listings the reader reads, and stops with the reader", async () => {
    setup({ enabled: true, tabName: "5" });
    const { useStashPricer } = await import("@/web/appraiser/use-stash-pricer");
    const { state } = useStashPricer();

    await useStashReader().checkNow();
    expect([...state.prices.keys()]).toEqual(
      useStashReader().state.listings.map((listing) => listing.id),
    );

    const { AppConfig } = await import("@/web/Config");
    const { requireWidget } = await import("@/web/settings/utils");
    requireWidget<AppraiserWidget>("appraiser", AppConfig()).enabled = false;
    useStashReader().refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(state).toMatchObject({ status: "off", counts: { listings: 0 } });
  });

  it("sends nothing while the price check widget is shown", async () => {
    setup({ enabled: true }, { wmWants: "show" });

    await useStashReader().checkNow();

    expect(site.searches).toEqual([]);
    expect(useStashReader().state.status).toBe("price-check-open");
  });

  /** Renders the panel in English with the reader, pricer and detector states given, and returns its HTML. */
  async function panelHtml(
    settings: Partial<AppraiserWidget>,
    state: Partial<ReaderState>,
    pricing: Partial<PricerState> = {},
  ): Promise<string> {
    setup({ enabled: true, ...settings });
    setupFetchMock();
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    vi.stubGlobal("window", {
      innerWidth: 1920,
      innerHeight: 1080,
      devicePixelRatio: 1,
      addEventListener: () => {},
    });
    vi.stubGlobal("navigator", { userAgent: "Windows NT 10.0 Electron" });
    const { init } = await import("@/web/i18n");
    const { default: panel } = await import(
      "@/web/appraiser/WidgetAppraiser.vue"
    );
    const { useStashPricer } = await import("@/web/appraiser/use-stash-pricer");
    const app = createSSRApp(panel, { config: widgetWith(settings) });
    app.use(await init("en"));
    app.provide("wm", {});
    Object.assign(useStashReader().state, state);
    // The pricer follows the listings first, then the test sets the state it shows
    await nextTick();
    Object.assign(useStashPricer().state, pricing);
    return await renderToString(app);
  }

  /** Renders the panel as `panelHtml()` does, and returns its text lines joined by `|`. */
  async function panelText(
    ...args: Parameters<typeof panelHtml>
  ): Promise<string> {
    return (await panelHtml(...args))
      .replace(/<[^>]*>/g, "\n")
      .replaceAll("&#39;", "'")
      .replaceAll("&quot;", '"')
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .join(" | ");
  }

  it("shows the tab, the count, the checks, the searches and the status", async () => {
    const text = await panelText({}, { status: "checking" });

    expect(text).toMatch(
      /^Appraiser \| Tab: kalandra \| Items: 0 \| Last refresh: never \| Searches in 6 hours: \? \/ 400 \| Refreshing\.\.\. \| Refresh/,
    );
  });

  it("says what to check when the site has no item of the account", async () => {
    const text = await panelText({ tabName: "Q1" }, { status: "waiting" });

    expect(text).toContain(
      "No unpriced items found for Seller05#0005 in Standard. Check the account name, and that the tab is public and has no price. New items take a few minutes to appear. | Up to date",
    );
  });

  it("names the tabs that have the items when the user's tab has none", async () => {
    const text = await panelText(
      { tabName: "Q1" },
      { status: "waiting", tabs: ["7", "Dump"] },
    );

    expect(text).toContain(
      'No unpriced items in "Q1". Yours are in: "7", "Dump" | Up to date',
    );
  });

  it("shows the error, how many of more listings are loaded, and a budget limited to 600", async () => {
    const text = await panelText(
      { searchBudget: 900 },
      { status: "error", error: "Rate limit exceeded", total: 150, read: 100 },
    );

    expect(text).toContain("/ 600");
    expect(text).toContain("100 of 150 unpriced items are loaded.");
    expect(text).toContain("Trade site error: Rate limit exceeded");
  });

  it("shows the button that loads all only when one search does not return all", async () => {
    const settings = { searchBudget: 400 };
    const state = { status: "waiting", total: 150, read: 150 } as const;

    expect(await panelText(settings, { ...state, hasMore: true })).toContain(
      "Load all",
    );
    expect(
      await panelText(settings, { ...state, hasMore: false }),
    ).not.toContain("Load all");
  });

  it.each([
    ["no-account", "Set your account name on the Price check page"],
    ["no-league", "Loading leagues..."],
    ["price-check-open", "Paused during price check"],
    ["busy", "Waiting for your price check"],
    ["budget-reached", "Search limit reached"],
    ["rate-limited", "Rate limited by the trade site"],
    ["checking", "Refreshing..."],
  ] as const)("shows why it waits: %s", async (status, shown) => {
    expect(await panelText({}, { status })).toContain(shown);
  });

  /** Listings of the first saved items in the tab, one for each price given. */
  function priced(prices: ListingPrice[]) {
    const listings = prices.map((_, idx) =>
      present(readListing(copyOf(SAVED[idx], `listing-${idx}`, "kalandra"))),
    );
    const map = new Map(prices.map((price, idx) => [`listing-${idx}`, price]));
    return { listings, map };
  }

  it("shows the pricing progress, the next search and the most valuable items first", async () => {
    const { listings, map } = priced([
      {
        status: "priced",
        value: 0.5,
        low: 0.5,
        high: 0.5,
        reliability: null,
        source: "price-file",
      },
      {
        status: "priced",
        value: 2,
        low: 2,
        high: 3,
        reliability: "high",
        source: "listings",
      },
      { status: "too-few" },
      { status: "cannot-read", reason: "stash_prices.unreadable" },
      { status: "queued" },
    ]);

    const text = await panelText(
      {},
      { status: "waiting", listings },
      {
        status: "waiting",
        prices: map,
        counts: countPrices(map),
        nextSearchAt: Date.now() + 12_000,
      },
    );

    // Without a core currency from a price file, the estimated value text writes Divine Orbs
    expect(text).toContain(
      "4 of 5 priced, next in 12s | 1 with too few listings, 1 unreadable, 0 failed | Most valuable: | Phoenix Brand | ~ 2 div | high reliability | Collector's Corsair Cap of Curvation | ~ 0 . 5 div | market price",
    );
  });

  it.each([
    ["budget-reached", {}, "Search limit reached"],
    ["pricing", { pricing: "listing-1" }, "Pricing Phoenix Brand..."],
    [
      "error",
      { error: "Rate limit exceeded" },
      "Pricing failed: Rate limit exceeded",
    ],
    ["no-prices", {}, "Loading prices..."],
  ] as const)("shows why pricing waits: %s", async (status, more, shown) => {
    const { listings, map } = priced([
      { status: "queued" },
      { status: "queued" },
    ]);

    const text = await panelText(
      {},
      { status: "waiting", listings },
      { status, prices: map, counts: countPrices(map), ...more },
    );

    expect(text).toContain("0 of 2 priced");
    expect(text).toContain(shown);
  });

  it("says when only the server's switch keeps it off", async () => {
    site.switchFile = { status: 404, body: "" };
    await useServerSwitch().check();
    expect(await panelText({}, { status: "off" })).toContain(
      "The appraiser is turned off by Kalandra's server.",
    );
    expect(await panelText({ enabled: false }, { status: "off" })).toContain(
      "The appraiser is off.",
    );
  });
});
