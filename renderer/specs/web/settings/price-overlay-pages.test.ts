import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  type Component,
  type ComponentPublicInstance,
  createSSRApp,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import { init } from "@/web/i18n";
import EstimatedValue from "@/web/price-check/settings-estimated-value.vue";
import PriceOverlay from "@/web/screen-reading/settings-price-overlay.vue";
import { stashPricesDefault } from "@/web/stash-prices/widget";

type Shared = ComponentPublicInstance & {
  key: string | null;
  showButton: boolean;
  alternativePricing: boolean;
  searchBudget: number | string;
};
type Estimate = ComponentPublicInstance & { suggestedPrice: boolean };

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** Renders a page with the features on or off, and returns its HTML and the component that has `field`. */
async function render<T>(
  page: Component,
  field: string,
  { expeditionPrices = false, enabled = false } = {},
) {
  setupTests({
    widgets: [
      priceCheckWidgetMock({ expeditionPrices, suggestedPrice: true }),
      Object.assign(stashPricesDefault(), { wmId: 3, enabled }),
    ],
  });
  const app = createSSRApp(page, { config: AppConfig() }).use(plugin);
  let model: T | undefined;
  app.mixin({
    created(this: ComponentPublicInstance) {
      if (field in this) model = this as T;
    },
  });
  return { html: await renderToString(app), model: present(model) };
}

describe("the Price overlay page", () => {
  it.each([
    { expeditionPrices: false, enabled: false, isOff: true },
    { expeditionPrices: true, enabled: false, isOff: false },
    { expeditionPrices: false, enabled: true, isOff: false },
  ])("says when no feature is on: %o", async ({ isOff, ...features }) => {
    const { html } = await render<Shared>(
      PriceOverlay,
      "searchBudget",
      features,
    );

    expect(html.includes("Both are off")).toBe(isOff);
    expect(html).toContain("Read the game window");
  });

  it("changes the settings that both features share, and keeps the budget between 0 and 600", async () => {
    const { model } = await render<Shared>(PriceOverlay, "searchBudget");
    model.key = "F4";
    model.showButton = true;
    model.alternativePricing = true;
    model.searchBudget = 700;

    expect(AppConfig()).toMatchObject({
      alternativePricing: true,
      screenReading: { key: "F4", showButton: true },
    });
    expect(AppConfig().widgets[1]).toMatchObject({ searchBudget: 600 });
    model.searchBudget = -3;
    expect(AppConfig().widgets[1]).toMatchObject({ searchBudget: 0 });
  });
});

describe("the Estimated value page", () => {
  it("turns the stash prices off with the estimated value", async () => {
    const { html, model } = await render<Estimate>(
      EstimatedValue,
      "suggestedPrice",
      { enabled: true },
    );
    expect(html).toContain("turning it off also turns them off");

    model.suggestedPrice = false;
    expect(AppConfig().widgets).toMatchObject([
      { suggestedPrice: false },
      { enabled: false },
    ]);
  });
});
