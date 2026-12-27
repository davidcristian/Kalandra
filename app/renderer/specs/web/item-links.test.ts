import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { type Component, createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { RareItem } from "@specs/Parser/items";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { init as loadGameData } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { init } from "@/web/i18n";
import ItemInfo from "@/web/item-check/ItemInfo.vue";
import CheckedItem from "@/web/price-check/CheckedItem.vue";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
  await loadGameData("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** Renders a component for an item, and returns the names of its buttons that open another site. */
async function links(
  page: Component,
  rawText: string,
  showItemCheck: boolean,
): Promise<string[]> {
  setupTests({
    widgets: [
      priceCheckWidgetMock({ showItemCheck, listingType: "securable" }),
    ],
  });
  const item = parseClipboard(rawText)._unsafeUnwrap();
  const app = createSSRApp(page, { item, advancedCheck: false }).use(plugin);
  app.provide("builtin-browser", () => {});
  const html = await renderToString(app);
  return [
    ...html.matchAll(/<button[^>]*>\s*(wiki|poedb|filterblade|CoE)\s*</g),
  ].map(([, name]) => name);
}

const ALL = ["wiki", "poedb", "filterblade", "CoE"];

it.each([
  ["Item info", ItemInfo, false, ALL],
  ["the price check with the setting on", CheckedItem, true, ALL],
  ["the price check with the setting off", CheckedItem, false, []],
])(
  "%s has these buttons for a rare item",
  async (_, page, showItemCheck, expected) => {
    expect(await links(page, RareItem.rawText, showItemCheck)).toEqual(
      expected,
    );
  },
);
