import { present } from "@specs/present";
import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { Host } from "@/web/background/IPC";
import { usePoeninja } from "@/web/background/Prices";
import { init as initI18n } from "@/web/i18n";
import { PRICE_HOST } from "@/web/background/price-source";
import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import {
  PricingResult,
  requestResults,
} from "@/web/price-check/trade/pathofexile-trade";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import SuggestedPriceLine from "@/web/price-check/trade/SuggestedPrice.vue";
import {
  PricedListing,
  SuggestedPrice,
  suggestedPriceText,
  suggestPrice,
} from "@/web/price-check/trade/suggested-price";

vi.mock("@/web/background/Leagues", async () => {
  const { computed, shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  const selected = computed(() => ({
    id: selectedId.value,
    realm: "pc-ggg",
    isPopular: true,
  }));
  return { useLeagues: () => ({ selectedId, selected }) };
});

interface PriceFile {
  itemOverviews: Array<{
    type: string;
    lines: Array<{ name: string; id?: string; primaryValue: number }>;
  }>;
}

interface SavedListing {
  id: string;
  listing: { price: { amount: number; currency: string } };
}

const FETCH_URL = "www.pathofexile.com/api/trade2/fetch/";

function readFixture(file: string): string {
  return fs.readFileSync(path.resolve(__dirname, file), "utf-8");
}

/** The price file fixture with a Greater Chaos Orb line, written in the key order of its Chaos Orb line. */
function priceFileWithGreaterChaosOrb(): string {
  const file: PriceFile = JSON.parse(
    readFixture(
      "../../../../../../services/prices/tests/fixtures/price_file.json",
    ),
  );
  const currency = present(
    file.itemOverviews.find((list) => list.type === "Currency"),
  );
  const chaos = present(currency.lines.find((line) => line.id === "chaos"));
  currency.lines.push({
    ...chaos,
    name: "Greater Chaos Orb",
    primaryValue: 0.05,
    id: "greater-chaos-orb",
  });
  return JSON.stringify(file);
}

/** The 21 saved listings, with the one priced in 3 Exalted Orbs changed to 3 Greater Chaos Orbs. */
function savedListings(): SavedListing[] {
  const saved: { result: SavedListing[] } = JSON.parse(
    readFixture("../../../docs/fetchResponses.json"),
  );
  const greaterChaos = present(
    saved.result.find((result) => result.id.startsWith("03d4465694")),
  );
  greaterChaos.listing.price.currency = "greater-chaos-orb";
  return saved.result;
}

/** The fetch response for the listings whose ids start with the requested ones. */
function fetchResponse(listings: SavedListing[], request: string): string {
  const ids = request.split("?")[0].split(",");
  return JSON.stringify({
    result: ids.map((id) =>
      present(listings.find((listing) => listing.id.startsWith(id))),
    ),
  });
}

function prices(results: PricingResult[]) {
  return results.map((result) => ({
    amount: result.priceAmount,
    currency: result.priceCurrency,
    value: result.normalizedPrice,
    valueCurrency: result.normalizedPriceCurrency?.id,
  }));
}

describe("requestResults prices", () => {
  let fetches: string[];

  beforeEach(async () => {
    setupTests({
      widgets: [
        priceCheckWidgetMock({ coreCurrency: "exalted", suggestedPrice: true }),
      ],
    });
    await init("en");
    fetches = [];
    // One fetch is allowed every 5 seconds, so a limiter left from the last test would delay this one
    RATE_LIMIT_RULES.FETCH.clear();
    RATE_LIMIT_RULES.FETCH.add(new RateLimiter(1, 5));
    const priceFile = priceFileWithGreaterChaosOrb();
    const listings = savedListings();
    vi.mocked(Host.proxy).mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith(`${PRICE_HOST}/prices/`)) {
        return new Response(priceFile);
      }
      if (!url.startsWith(FETCH_URL)) throw new Error(`No fake for ${url}`);
      const request = url.slice(FETCH_URL.length);
      fetches.push(request);
      return new Response(fetchResponse(listings, request));
    });
    const poeninja = usePoeninja();
    poeninja.queuePricesFetch();
    await vi.waitFor(() =>
      expect(
        poeninja.findPriceByQuery({ ns: "ITEM", name: "Greater Chaos Orb" }),
      ).not.toBeNull(),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("values a Greater Chaos Orb price by its trade tag, fresh and from the cache", async () => {
    const ids = ["00d17082eb", "03d4465694"];

    const fresh = await requestResults("query", ids, { accountName: "" });
    const cached = await requestResults("query", ids, { accountName: "" });

    expect(fetches).toEqual(["00d17082eb,03d4465694?query=query"]);
    const expected = [
      {
        amount: 1,
        currency: "alch",
        value: "1 . 5",
        valueCurrency: "exalted",
      },
      {
        amount: 3,
        currency: "G. chaos",
        value: "81",
        valueCurrency: "exalted",
      },
    ];
    expect(prices(fresh)).toEqual(expected);
    expect(prices(cached)).toEqual(expected);
  });

  it("values the saved listings in Divine Orbs and suggests a price from them", async () => {
    const ids = savedListings().map((listing) => listing.id);

    const results = await requestResults("query", ids, { accountName: "" });

    const byId = (prefix: string) =>
      present(results.find((result) => result.id.startsWith(prefix)));
    expect(byId("00d17082eb").priceDivines).toBe(0.002835);
    expect(byId("03d4465694").priceDivines).toBeCloseTo(0.15);
    expect(byId("2fa2f1ee71").priceDivines).toBe(3);
    expect(byId("65c7c4e8e6").priceDivines).toBeUndefined();
    expect(suggestPrice(results)).toEqual({
      price: 0.002835,
      low: 0.002835,
      high: 0.002835,
      reliability: "medium",
      sellers: 14,
      leftOut: 0,
    });
  });

  it("shows the reliability for the number of listings the search matched", async () => {
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    const listings = Array.from(
      { length: 20 },
      (_, i): PricedListing => ({
        priceDivines: 3,
        accountName: `seller-${i}`,
        isMine: false,
        isInstantBuyout: true,
        listedAt: 0,
      }),
    );
    const line = async (matched?: number) => {
      const props = { listings, matched, loading: false };
      const app = createSSRApp(SuggestedPriceLine, props);
      app.use(await initI18n("en"));
      return renderToString(app);
    };

    expect(await line(20)).toContain("high reliability");
    expect(await line()).toContain("high reliability");
    expect(await line(10000)).toContain("medium reliability");
  });

  const suggested = (price: number, low: number, high: number) => {
    const value: SuggestedPrice = {
      price,
      low,
      high,
      reliability: "low",
      sellers: 2,
      leftOut: 0,
    };
    return suggestedPriceText(value);
  };

  it("writes each part of the estimated value in the most valuable orb that it is worth about one of", () => {
    expect(suggested(0.01, 0.005, 0.02)).toEqual({
      price: "5 . 4 ex",
      range: "2 . 7 ~ 11 ex",
    });
    expect(suggested(3, 2, 4)).toEqual({ price: "3 div", range: "2 ~ 4 div" });
    // Each value has its own currency, and one close to a Divine Orb is one
    const cheapest = suggested(0.99, 0.5, 2);
    expect(cheapest).toEqual({ price: "1 div", range: "4 . 3 c ~ 2 div" });
    expect(suggested(3, 3, 3)).toEqual({ price: "3 div", range: "3 div" });
    // One Chaos Orb is 0.1173 Divine Orbs
    expect(suggested(0.1173, 0.1115, 0.3)).toEqual({
      price: "1 c",
      range: "1 ~ 2 . 6 c",
    });
    expect(suggested(0.111, 0.111, 0.111).price).toBe("60 ex");
  });
});
