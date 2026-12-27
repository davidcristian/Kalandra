import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSSRApp, type ComponentPublicInstance } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { AppConfig, type Config } from "@/web/Config";
import { init } from "@/web/i18n";
import { requireWidget } from "@/web/settings/utils";
import StashPricesOption from "@/web/stash-prices/StashPricesOption.vue";
import {
  stashPricesDefault,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";

type Option = ComponentPublicInstance & { enabled: boolean };

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function configWith(suggestedPrice: boolean): Config {
  setupTests({
    widgets: [
      priceCheckWidgetMock({ suggestedPrice }),
      { ...stashPricesDefault(), wmId: 3 },
    ],
  });
  return AppConfig();
}

function stashPricesOf(config: Config): StashPricesWidget {
  return requireWidget<StashPricesWidget>("stash-prices", config);
}

/** Renders the stash prices switch of `config`, and returns its HTML and the component. */
async function renderOption(config: Config) {
  let option: Option | undefined;
  // Vitest's node environment compiles .vue files for server rendering, so only renderToString runs them
  const app = createSSRApp(StashPricesOption, { config }).use(plugin);
  app.mixin({
    created(this: ComponentPublicInstance) {
      if ("enabled" in this) option = this as Option;
    },
  });
  const html = await renderToString(app);
  return { html, option: present(option) };
}

describe("the stash prices switch", () => {
  it("adds the widget's button to the main button bar while stash prices is on", async () => {
    const config = configWith(true);
    const { html, option } = await renderOption(config);

    expect(html).toContain("Enable stash prices");
    expect(html).not.toContain("disabled");
    option.enabled = true;
    expect(stashPricesOf(config)).toMatchObject({
      enabled: true,
      wmFlags: ["invisible-on-blur"],
    });

    stashPricesOf(config).wmWants = "show";
    option.enabled = false;
    expect(stashPricesOf(config)).toMatchObject({
      enabled: false,
      wmWants: "hide",
      wmFlags: ["invisible-on-blur", "menu::skip"],
    });
  });

  it("stays off and cannot be clicked while the estimated value is off", async () => {
    const config = configWith(false);
    const { html, option } = await renderOption(config);

    expect(html).toContain("disabled");
    option.enabled = true;
    expect(stashPricesOf(config)).toMatchObject({
      enabled: false,
      wmFlags: ["invisible-on-blur", "menu::skip"],
    });
  });
});
