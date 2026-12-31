import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import {
  sentSamples,
  signIn,
} from "@specs/web/price-check/sharing/fake-trade-site";
import {
  copyOf,
  FakeTradeSite,
  SAVED,
} from "@specs/web/stash-prices/fake-trade-site";
import { HELD_MS } from "@/web/stash-prices/search-queue";

vi.mock("@/web/background/Leagues", async (importOriginal) => {
  const { computed, shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  const selected = computed(() => ({
    id: "Standard",
    realm: "pc-ggg",
    isPopular: true,
  }));
  return {
    ...(await importOriginal<object>()),
    useLeagues: () => ({ selectedId, selected }),
  };
});

// The value of an Exalted Orb in Divine Orbs in the price file fixture
const EXALTED = 0.001846;
const PRICE_FILE = path.resolve(
  __dirname,
  "../../../../../services/prices/tests/fixtures/price_file.json",
);
const NOVA = { name: "Frostflame Nova", level: 20 };

let site: FakeTradeSite;
let priceCheck: { wmWants: string };

/** Returns the app's pricer with its price file loaded and one page of offers on the trade site. */
async function start() {
  const { Host } = await import("@/web/background/IPC");
  const { PRICE_HOST } = await import("@/web/background/price-source");
  vi.mocked(Host.proxy).mockImplementation(async (url, init) =>
    String(url).startsWith(PRICE_HOST)
      ? new Response(fs.readFileSync(PRICE_FILE))
      : await site.proxy(url, init),
  );
  vi.mocked(Host.sendEvent).mockClear();
  signIn(Host);
  const { usePoeninja } = await import("@/web/background/Prices");
  const poeninja = usePoeninja();
  poeninja.queuePricesFetch();
  await vi.waitFor(() => {
    expect(poeninja.xchgRate.value).toBeDefined();
  });
  const { useGemPricer } = await import(
    "@/web/expedition-prices/use-gem-pricer"
  );
  return useGemPricer();
}

beforeEach(async () => {
  vi.useFakeTimers();
  // The rate limiters and the price file are shared state of their modules, so each test imports new ones
  vi.resetModules();
  const widget = priceCheckWidgetMock({
    apiLatencySeconds: 2,
    coreCurrency: "exalted",
  });
  priceCheck = widget;
  setupTests({
    accountName: "Seller05#0005",
    widgets: [widget],
  });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  (await import("@/web/parser-settings")).connectParserSettings();
  (await import("@/web/background/TradeData")).connectTradeLists();
  await (await import("@/assets/data")).init("en");
  site = new FakeTradeSite();
  site.offers = [10, 12, 14].map((amount, i) => {
    const offer = copyOf(SAVED[0], `offer-${i}`, "Shop");
    offer.listing.account = { name: `Offer${i}#000${i}`, online: null };
    offer.listing.price = { type: "~b/o", amount, currency: "exalted" };
    return offer;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useGemPricer", () => {
  it("searches the gem with its level, and prices it from the cheapest listings", async () => {
    const pricer = await start();
    pricer.ask({ ...NOVA, askedBy: "click" });
    await vi.advanceTimersByTimeAsync(HELD_MS);

    expect(site.searches).toHaveLength(1);
    expect(site.searches[0].body).toMatchObject({
      query: {
        type: "Frostflame Nova",
        filters: { misc_filters: { filters: { gem_level: { min: 20 } } } },
      },
    });
    expect(JSON.stringify(site.searches[0].body)).not.toContain('"max":20');
    const price = pricer.priceOf(NOVA);
    expect(price?.status === "priced" && price.value).toBeCloseTo(10 * EXALTED);
    const { Host } = await import("@/web/background/IPC");
    expect(sentSamples(Host)).toMatchObject([
      { source: "expedition", item: { kind: "GEM", gemLevel: 20 } },
    ]);
  });

  it("shares no gem of which nobody says that it was clicked", async () => {
    const pricer = await start();
    pricer.ask(NOVA);
    await vi.advanceTimersByTimeAsync(HELD_MS);

    expect(pricer.priceOf(NOVA)?.status).toBe("priced");
    const { Host } = await import("@/web/background/IPC");
    expect(sentSamples(Host)).toEqual([]);
  });

  it.each([20, 12])(
    "compares a level %i gem only with that level when it is asked to",
    async (level) => {
      const pricer = await start();
      pricer.ask({ ...NOVA, level, exactLevel: true });
      await vi.advanceTimersByTimeAsync(HELD_MS);

      expect(site.searches[0].body).toMatchObject({
        query: {
          filters: {
            misc_filters: {
              filters: { gem_level: { min: level, max: level } },
            },
          },
        },
      });
      expect(pricer.priceOf({ ...NOVA, level })).toBeUndefined();
    },
  );

  it("searches any level of a gem whose row names none", async () => {
    const pricer = await start();
    pricer.ask({ name: "Frostflame Nova", level: undefined });
    await vi.advanceTimersByTimeAsync(HELD_MS);

    expect(site.searches).toHaveLength(1);
    expect(JSON.stringify(site.searches[0].body)).not.toContain("gem_level");
  });

  it("searches nothing that the game data does not know", async () => {
    const pricer = await start();
    pricer.ask({ name: "No Such Gem", level: 20 });
    await vi.advanceTimersByTimeAsync(HELD_MS);

    expect(site.searches).toEqual([]);
  });

  it("waits while the price check is shown", async () => {
    const pricer = await start();
    priceCheck.wmWants = "show";
    pricer.ask(NOVA);
    await vi.advanceTimersByTimeAsync(5 * HELD_MS);
    expect(site.searches).toEqual([]);

    priceCheck.wmWants = "hide";
    await vi.advanceTimersByTimeAsync(HELD_MS);
    expect(site.searches).toHaveLength(1);
  });

  it("fetches no listing while a price check opened after the search is shown, and searches once", async () => {
    const pricer = await start();
    const { proxy } = site;
    site.proxy = async (url, init) => {
      if (site.searches.length === 0) priceCheck.wmWants = "show";
      return await proxy(url, init);
    };
    pricer.ask(NOVA);
    await vi.advanceTimersByTimeAsync(100_000);
    expect([site.searches.length, site.fetches.length]).toEqual([1, 0]);
    expect(pricer.priceOf(NOVA)).toBeUndefined();
    expect(pricer.isQueued(NOVA)).toBe(true);

    priceCheck.wmWants = "hide";
    await vi.advanceTimersByTimeAsync(30_000);
    expect([site.searches.length, site.fetches.length]).toEqual([1, 1]);
    expect(pricer.priceOf(NOVA)?.status).toBe("priced");
  });

  it("leaves 5 searches of each longer window to the user", async () => {
    const pricer = await start();
    const { RATE_LIMIT_RULES } = await import("@/web/price-check/trade/common");
    const { RateLimiter } = await import("@/web/price-check/trade/RateLimiter");
    const minute = new RateLimiter(15, 60);
    minute.addHits(10);
    RATE_LIMIT_RULES.SEARCH.add(minute);
    pricer.ask(NOVA);
    expect(pricer.state.nextSearchAt).toBe(Date.now() + 60_000);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(site.searches).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);
    expect(site.searches).toHaveLength(1);
  });

  it("knows when enough of the older searches of a window are over", async () => {
    const pricer = await start();
    const { RATE_LIMIT_RULES } = await import("@/web/price-check/trade/common");
    const { RateLimiter } = await import("@/web/price-check/trade/RateLimiter");
    const minute = new RateLimiter(15, 60);
    minute.addHits(1);
    await vi.advanceTimersByTimeAsync(10_000);
    minute.addHits(1);
    await vi.advanceTimersByTimeAsync(10_000);
    minute.addHits(9);
    RATE_LIMIT_RULES.SEARCH.add(minute);
    pricer.ask(NOVA);

    expect(pricer.state.nextSearchAt).toBe(Date.now() + 50_000);
  });
});
