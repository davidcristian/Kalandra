import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  type Component,
  type ComponentPublicInstance,
  createSSRApp,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { NormalItem, RareItem } from "@specs/Parser/items";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { init as loadGameData } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { init } from "@/web/i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import CheckedItem from "@/web/price-check/CheckedItem.vue";
import type { ItemFilters } from "@/web/price-check/filters/interfaces";
import { searchDefaults } from "@/web/price-check/search-defaults";
import SearchDefaults from "@/web/price-check/SearchDefaults.vue";
import OnlineFilter from "@/web/price-check/trade/OnlineFilter.vue";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

const parse = (text: string) => parseClipboard(text)._unsafeUnwrap();

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
  await loadGameData("en");
});

beforeEach(() => {
  setupTests({
    widgets: [
      priceCheckWidgetMock({ defaultCurrency: "divine", listingType: "any" }),
    ],
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** Renders a component, and returns its HTML and the instance that has `field`. */
async function render<T>(page: Component, props: object, field: string) {
  const app = createSSRApp(page, { ...props }).use(plugin);
  app.provide("builtin-browser", () => {});
  let model: T | undefined;
  app.mixin({
    created(this: ComponentPublicInstance) {
      if (field in this) model ??= this as T;
    },
  });
  return { html: await renderToString(app), model: present(model) };
}

describe("searchDefaults", () => {
  it("starts another item with the currency of the settings", () => {
    const previous = { item: parse(NormalItem.rawText), currency: "chaos" };

    expect(searchDefaults(parse(RareItem.rawText), previous)).toEqual({
      currency: "divine",
      listingType: "any",
    });
  });

  it.each(["chaos", undefined])(
    "keeps the currency %s that was chosen for the same item",
    (currency) => {
      const item = parse(RareItem.rawText);

      expect(searchDefaults(item, { item, currency }).currency).toBe(currency);
    },
  );

  it("starts with any currency when the settings have none", () => {
    setupTests({
      widgets: [
        priceCheckWidgetMock({ defaultCurrency: null, listingType: "online" }),
      ],
    });

    expect(searchDefaults(parse(RareItem.rawText))).toEqual({
      currency: undefined,
      listingType: "online",
    });
  });
});

it("a price check starts with the listing type and the currency of the settings", async () => {
  const { model } = await render<{ itemFilters: ItemFilters }>(
    CheckedItem,
    { item: parse(RareItem.rawText), advancedCheck: false },
    "itemFilters",
  );

  expect(model.itemFilters.trade).toMatchObject({
    currency: "divine",
    listingType: "any",
  });
});

describe("the choices of a search", () => {
  const LISTING = [
    "Instant or Online",
    "Instant",
    "Online",
    "Offline & Online",
  ];
  const CURRENCY = [
    "Any Currency",
    "Exalted Orbs",
    "Chaos Orb",
    "Divine Orb",
    "Ex/Div Orbs",
  ];

  it("are the same in the settings and in the price check", async () => {
    const widget = priceCheckWidgetMock({
      defaultCurrency: null,
      listingType: "securable",
    });
    const settings = await render(
      SearchDefaults,
      { config: { widgets: [widget] } },
      "$props",
    );
    const options = [
      ...settings.html.matchAll(/<option[^>]*>\s*([^<]*?)\s*</g),
    ].map(([, text]) => text.replace("&amp;", "&"));
    const trade = { listingType: "securable", currency: undefined };
    const priceCheck = await render(
      OnlineFilter,
      { filters: { trade }, byTime: true, api: "trade" },
      "$props",
    );
    const text = priceCheck.html.replaceAll("&amp;", "&");

    expect(options).toEqual([...LISTING, ...CURRENCY]);
    for (const label of options) expect(text).toContain(label);
    // The listing type, the time and the currency
    expect(text.match(/fa-check-circle/g)).toHaveLength(3);
  });

  it("are saved on the price check widget", async () => {
    const widget = priceCheckWidgetMock();
    const { model } = await render<
      Pick<PriceCheckWidget, "listingType" | "defaultCurrency">
    >(SearchDefaults, { config: { widgets: [widget] } }, "listingType");
    model.listingType = "available";
    model.defaultCurrency = "chaos";

    expect(widget).toMatchObject({
      listingType: "available",
      defaultCurrency: "chaos",
    });
  });
});
