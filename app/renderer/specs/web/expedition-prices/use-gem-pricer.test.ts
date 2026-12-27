import { AppConfig } from "@/web/Config";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import {
  copyOf,
  FakeTradeSite,
  SAVED,
} from "@specs/web/stash-prices/fake-trade-site";
import { HELD_MS } from "@/web/stash-prices/search-queue";
import {
  stashPricesDefault,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";

vi.mock("@/web/background/Leagues", async () => {
  const { computed, shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  const selected = computed(() => ({
    id: "Standard",
    realm: "pc-ggg",
    isPopular: true,
  }));
  return { useLeagues: () => ({ selectedId, selected }) };
});

const reader = vi.hoisted(() => ({ state: { status: "off" } }));
vi.mock("@/web/stash-prices/use-stash-reader", () => ({
  useStashReader: () => reader,
}));

// The value of an Exalted Orb in Divine Orbs in the price file fixture
const EXALTED = 0.001846;
const PRICE_FILE = path.resolve(
  __dirname,
  "../../../../../services/prices/tests/fixtures/price_file.json",
);
const NOVA = { name: "Frostflame Nova", level: 20 };

let site: FakeTradeSite;
let priceCheck: { wmWants: string };
let stash: StashPricesWidget;

/** Returns the app's pricer with its price file loaded and one page of offers on the trade site. */
async function start() {
  const { Host } = await import("@/web/background/IPC");
  const { PRICE_HOST } = await import("@/web/background/price-source");
  vi.mocked(Host.proxy).mockImplementation(async (url, init, sender) =>
    String(url).startsWith(PRICE_HOST)
      ? new Response(fs.readFileSync(PRICE_FILE))
      : await site.proxy(url, init, sender),
  );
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
  stash = stashPricesDefault();
  setupTests({
    accountName: "Seller05#0005",
    widgets: [widget, stash],
  });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  (await import("@/web/parser-settings")).connectParserSettings();
  (await import("@/web/background/TradeData")).connectTradeLists();
  await (await import("@/assets/data")).init("en");
  reader.state.status = "off";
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
    pricer.ask(NOVA);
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
    expect(site.senders).toEqual(["queue", "queue"]);
  });

  it("searches as main when only a click on a gem's button searches it", async () => {
    AppConfig().alternativePricing = true;
    const pricer = await start();
    pricer.ask(NOVA);
    await vi.advanceTimersByTimeAsync(HELD_MS);

    expect(site.senders).toEqual(["main", "main"]);
  });

  it.each([
    ["an automatic search", false, true],
    ["a clicked gem, which is sent as main", true, false],
  ])(
    "tells whether the site blocks the queue when it refuses %s",
    async (_, onClick, isBlock) => {
      AppConfig().alternativePricing = onClick;
      const { queueBlocks } = await import("@/web/stash-prices/queue-block");
      const pricer = await start();
      site.failure = { status: 403, body: "<html></html>" };
      pricer.ask(NOVA);
      await vi.advanceTimersByTimeAsync(HELD_MS);

      expect(pricer.priceOf(NOVA)?.status).toBe("failed");
      expect(queueBlocks.value).toBe(isBlock ? 1 : 0);
    },
  );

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

  it.each<[string, () => void, () => void]>([
    [
      "the price check is shown",
      () => (priceCheck.wmWants = "show"),
      () => (priceCheck.wmWants = "hide"),
    ],
    [
      "the stash prices check the tab",
      () => (reader.state.status = "checking"),
      () => (reader.state.status = "waiting"),
    ],
    [
      "the search budget is 0",
      () => (stash.searchBudget = 0),
      () => (stash.searchBudget = 400),
    ],
  ])("waits while %s", async (_, hold, release) => {
    const pricer = await start();
    hold();
    pricer.ask(NOVA);
    await vi.advanceTimersByTimeAsync(5 * HELD_MS);
    expect(site.searches).toEqual([]);

    release();
    await vi.advanceTimersByTimeAsync(HELD_MS);
    expect(site.searches).toHaveLength(1);
  });

  it("with buttons, searches with a search budget of 0, which holds only the searches nobody clicked for", async () => {
    AppConfig().alternativePricing = true;
    stash.searchBudget = 0;
    const pricer = await start();
    pricer.ask(NOVA);
    await vi.advanceTimersByTimeAsync(HELD_MS);

    expect(site.searches).toHaveLength(1);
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
