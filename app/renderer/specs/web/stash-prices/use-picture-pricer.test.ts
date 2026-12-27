import fs from "fs";
import path from "path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RareItem } from "@specs/Parser/items";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { stashPricesDefault } from "@/web/stash-prices/widget";
import { copyOf, FakeTradeSite, SAVED } from "./fake-trade-site";

vi.mock("@/web/background/Leagues", async () => {
  const { shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  const selected = shallowRef({
    id: "Standard",
    realm: "pc-ggg",
    isPopular: true,
  });
  return { useLeagues: () => ({ selectedId, selected }) };
});

const PRICE_FILE = path.resolve(
  __dirname,
  "../../../../../services/prices/tests/fixtures/price_file.json",
);

beforeEach(async () => {
  vi.useFakeTimers();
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
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("searches an item that the user clicked as main, not as the queue", async () => {
  const site = new FakeTradeSite();
  site.offers = [10, 12, 14].map((amount, at) => {
    const offer = copyOf(SAVED[0], `offer-${at}`, "Shop");
    offer.listing.account = { name: `Offer${at}#000${at}`, online: null };
    offer.listing.price = { type: "~b/o", amount, currency: "exalted" };
    return offer;
  });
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
  pricer.copied("a", RareItem.rawText);
  await vi.advanceTimersByTimeAsync(10_000);

  expect(pricer.prices.value.get("a")?.status).toBe("priced");
  expect(site.senders).toEqual(["main", "main"]);
});
