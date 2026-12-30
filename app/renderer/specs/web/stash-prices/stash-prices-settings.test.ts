import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSSRApp, type ComponentPublicInstance } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { useServerSwitch } from "@/web/appraiser/use-stash-reader";
import { appraiserDefault } from "@/web/appraiser/widget";
import { Host } from "@/web/background/IPC";
import { AppConfig, type Config } from "@/web/Config";
import { init } from "@/web/i18n";
import { requireWidget } from "@/web/settings/utils";
import SettingsStashPrices from "@/web/stash-prices/settings-stash-prices.vue";
import {
  stashPricesDefault,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";
import { FakeTradeSite } from "../appraiser/fake-trade-site";

type Detection = ComponentPublicInstance & {
  gridUnit: "px" | "%";
  gridLeft: number | string;
  gridTop: number | string;
  gridCell: number | string;
  alignmentView: boolean;
};

type Highlights = ComponentPublicInstance & {
  toggles: Array<{ key: string; model: { value: boolean } }>;
  amount: number | string;
  currency: "chaos" | "exalted" | "div";
};

let plugin: Awaited<ReturnType<typeof init>>;

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  plugin = await init("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function stashConfig(accountName = "Seller05#0005"): Config {
  setupTests({
    accountName,
    widgets: [priceCheckWidgetMock(), { ...stashPricesDefault(), wmId: 3 }],
  });
  return AppConfig();
}

function stashPricesOf(config: Config): StashPricesWidget {
  return requireWidget<StashPricesWidget>("stash-prices", config);
}

/** Renders the Stash prices page of `config`, and returns its HTML and its components. */
async function renderPage(config: Config, onWindows = true) {
  vi.stubGlobal("navigator", {
    userAgent: `${onWindows ? "Windows" : "Linux"} Electron`,
  });
  let detection: Detection | undefined;
  let highlights: Highlights | undefined;
  // Vitest's node environment compiles .vue files for server rendering, so only renderToString runs them
  const app = createSSRApp(SettingsStashPrices, { config }).use(plugin);
  app.mixin({
    created(this: ComponentPublicInstance) {
      if ("gridLeft" in this) detection = this as Detection;
      if ("toggles" in this) highlights = this as Highlights;
    },
  });
  const html = await renderToString(app);
  return {
    html,
    get detection() {
      return present(detection);
    },
    highlights: present(highlights),
  };
}

describe("the Stash prices settings page", () => {
  it("has the switch of the stash prices, which needs the estimated value", async () => {
    const { html } = await renderPage(stashConfig());

    expect(html).toContain("Enable stash prices");
    expect(html).toContain("Requires Estimated value.");
  });

  it("has the settings of the appraiser once the server allows it", async () => {
    vi.mocked(Host.proxy).mockImplementation(new FakeTradeSite().proxy);
    const config = stashConfig();
    config.widgets.push(Object.assign(appraiserDefault(), { wmId: 4 }));
    expect((await renderPage(config)).html).not.toContain("Stash tab name");

    await useServerSwitch().check();
    const { html } = await renderPage(config);
    useServerSwitch().stop();
    expect(html).toMatch(
      /Enable stash prices[^]*Stash tab name[^]*Max trade searches per 5 minutes[^]*Highlight/,
    );
  });

  it("has the settings of the grid only where a picture is taken", async () => {
    const config = stashConfig();
    const { html } = await renderPage(config, false);
    expect(html).toContain("Remind me of the hotkey");
    expect(html).not.toContain("Show grid");
    expect((await renderPage(config)).html).toContain("Show grid");
  });

  it("sets the grid correction, each part from -1000 to 1000", async () => {
    const config = stashConfig();
    const { detection } = await renderPage(config);

    detection.gridUnit = "%";
    detection.gridLeft = 1.5;
    detection.gridTop = -2000;
    // An emptied number field gives an empty text
    detection.gridCell = "";
    expect(stashPricesOf(config)).toMatchObject({
      gridCorrection: { unit: "%", left: 1.5, top: -1000, cell: 0 },
    });
  });

  it("turns each highlight off, and sets the trash threshold at 0 or more", async () => {
    const config = stashConfig();
    const { html, highlights } = await renderPage(config);

    expect(html).toContain("Highlight");
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
    expect(html).toContain("Chaos Orb");
    expect(html).toContain("Exalted Orb");
    expect(html).toContain("Divine Orb");
    const [valuable, trash] = highlights.toggles;
    valuable.model.value = false;
    highlights.amount = -2;
    highlights.currency = "div";
    expect(stashPricesOf(config)).toMatchObject({
      highlightValuable: false,
      highlightTrash: true,
      trashThreshold: { amount: 0, currency: "div" },
    });

    trash.model.value = false;
    // An emptied number field gives an empty text
    highlights.amount = "";
    expect(stashPricesOf(config)).toMatchObject({
      highlightValuable: false,
      highlightTrash: false,
      trashThreshold: { amount: 1, currency: "div" },
    });
    highlights.amount = 2.5;
    expect(stashPricesOf(config).trashThreshold.amount).toBe(2.5);
  });

  it("turns the grid alignment view on next to the grid correction", async () => {
    const config = stashConfig();
    const { html, detection } = await renderPage(config);

    expect(html).toMatch(/Cell size[\s\S]*Show grid/);
    detection.alignmentView = true;
    expect(stashPricesOf(config).alignmentView).toBe(true);
  });
});
