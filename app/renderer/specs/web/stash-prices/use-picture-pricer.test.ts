import fs from "fs";
import path from "path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FracturedSpiritAmulet, RareItem } from "@specs/Parser/items";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { sentSamples } from "@specs/web/price-check/sharing/fake-trade-site";
import { stashPricesDefault } from "@/web/stash-prices/widget";
import { copyOf, FakeTradeSite, SAVED } from "./fake-trade-site";

vi.mock("@/web/background/Leagues", async (importOriginal) => {
  const { shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  const selected = shallowRef({
    id: "Standard",
    realm: "pc-ggg",
    isPopular: true,
  });
  return {
    ...(await importOriginal<object>()),
    useLeagues: () => ({ selectedId, selected }),
  };
});

const PRICE_FILE = path.resolve(
  __dirname,
  "../../../../../services/prices/tests/fixtures/price_file.json",
);

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubEnv("MODE", "development");
  // The rate limiters and the price file are shared state of their modules
  vi.resetModules();
  setupTests({
    accountName: "Seller05#0005",
    widgets: [
      priceCheckWidgetMock({ apiLatencySeconds: 2, coreCurrency: "exalted" }),
      stashPricesDefault(),
    ],
  });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  (await import("@/web/parser-settings")).connectParserSettings();
  (await import("@/web/background/TradeData")).connectTradeLists();
  await (await import("@/assets/data")).init("en");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Copies an item for the pricer, and returns its price, the trade site with one listing per amount and the app's host. */
async function price(text: string, amounts: number[]) {
  const site = new FakeTradeSite();
  site.offers = amounts.map((amount, at) => {
    const offer = copyOf(SAVED[0], `offer-${at}`, "Shop");
    offer.listing.account = { name: `Offer${at}#000${at}`, online: null };
    offer.listing.price = { type: "~b/o", amount, currency: "exalted" };
    return offer;
  });
  const { Host } = await import("@/web/background/IPC");
  const { PRICE_HOST } = await import("@/web/background/price-source");
  vi.mocked(Host.proxy).mockImplementation(async (url, init) =>
    String(url).startsWith(PRICE_HOST)
      ? new Response(fs.readFileSync(PRICE_FILE))
      : await site.proxy(url, init),
  );
  const { usePoeninja } = await import("@/web/background/Prices");
  const poeninja = usePoeninja();
  poeninja.queuePricesFetch();
  await vi.waitFor(() => {
    expect(poeninja.xchgRate.value).toBeDefined();
  });
  // The detector of the picture reads the size of the page
  vi.stubGlobal("window", {
    innerWidth: 1920,
    innerHeight: 1080,
    devicePixelRatio: 1,
    addEventListener: () => {},
  });
  const { usePicturePricer } = await import(
    "@/web/stash-prices/use-picture-pricer"
  );
  const pricer = usePicturePricer();

  pricer.startCopy("a");
  pricer.copied("a", text);
  await vi.advanceTimersByTimeAsync(10_000);
  return { status: pricer.prices.value.get("a")?.status, site, Host };
}

it("searches a copied item once and prices it from the listings", async () => {
  const { status, site, Host } = await price(RareItem.rawText, [10, 12, 14]);

  expect(status).toBe("priced");
  expect([site.searches.length, site.fetches.length]).toEqual([1, 1]);
  expect(sentSamples(Host)).toMatchObject([{ sample: { source: "stash" } }]);
});

it("searches a fractured crafting base once, as its Base item tab, and gives it no price from two sellers", async () => {
  const { status, site } = await price(FracturedSpiritAmulet.rawText, [10, 12]);

  expect(status).toBe("too-few");
  expect(site.searches).toHaveLength(1);
  expect(site.searches[0].body).toMatchObject({
    query: {
      type: "Solar Amulet",
      filters: { type_filters: { filters: { ilvl: { min: 81 } } } },
    },
  });
});
