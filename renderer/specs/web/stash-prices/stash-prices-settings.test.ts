import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createSSRApp, type ComponentPublicInstance } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { AppConfig, type Config } from "@/web/Config";
import { init } from "@/web/i18n";
import { requireWidget } from "@/web/settings/utils";
import SettingsStashPrices from "@/web/stash-prices/settings-stash-prices.vue";
import {
  stashPricesDefault,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";

type Page = ComponentPublicInstance & {
  intervalMinutes: number | string;
  maxItems: number | string;
  searchBudget: number | string;
};

type Detection = ComponentPublicInstance & {
  captureEnabled: boolean;
  quadTab: boolean;
  folderTab: boolean;
  controllerLayout: boolean;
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

function configWith(accountName: string): Config {
  setupTests({
    accountName,
    widgets: [priceCheckWidgetMock(), { ...stashPricesDefault(), wmId: 3 }],
  });
  return AppConfig();
}

function stashPricesOf(config: Config): StashPricesWidget {
  return requireWidget<StashPricesWidget>("stash-prices", config);
}

/** Runs the page on an operating system. Only the app on Windows can take a picture of the game window. */
function runOn(system: string) {
  vi.stubGlobal("navigator", { userAgent: `${system} Electron` });
}

/** Renders the Stash prices page of `config`, and returns its HTML and the page component. */
async function renderPage(config: Config) {
  let page: Page | undefined;
  let detection: Detection | undefined;
  let highlights: Highlights | undefined;
  // Vitest's node environment compiles .vue files for server rendering, so only renderToString runs them
  const app = createSSRApp(SettingsStashPrices, { config }).use(plugin);
  app.mixin({
    created(this: ComponentPublicInstance) {
      if ("intervalMinutes" in this) page = this as Page;
      if ("gridLeft" in this) detection = this as Detection;
      if ("toggles" in this) highlights = this as Highlights;
    },
  });
  const html = await renderToString(app);
  return {
    html,
    page: present(page),
    detection: present(detection),
    highlights: present(highlights),
  };
}

describe("the Stash prices settings page", () => {
  beforeEach(() => {
    runOn("Linux");
  });

  it("has the switch of the stash prices, which needs the estimated value", async () => {
    const { html } = await renderPage(configWith("Seller05#0005"));

    expect(html).toContain("Enable stash prices");
    expect(html).toContain("Requires Estimated value.");
  });

  it("keeps the interval at 5 minutes or more", async () => {
    const config = configWith("Seller05#0005");
    const { page } = await renderPage(config);

    page.intervalMinutes = 2;
    expect(stashPricesOf(config)).toMatchObject({
      intervalMinutes: 5,
    });

    // An emptied number field gives an empty text
    page.intervalMinutes = "";
    expect(stashPricesOf(config)).toMatchObject({
      intervalMinutes: 10,
    });
  });

  it("has the most items to price, with 0 for no limit and a regular tab for no number", async () => {
    const config = configWith("Seller05#0005");
    const { html, page } = await renderPage(config);
    expect(html).toMatch(
      /Max items to price[\s\S]*100 items take approximately 25 minutes due to trade site rate limits[\s\S]*144 slots[\s\S]*576 slots[\s\S]*0 means no limit \(not recommended\)<[\s\S]*Max trade searches/,
    );
    expect(page.maxItems).toBe(144);
    for (const [entered, kept] of [
      [576.4, 576],
      [0, 0],
      [-1, 144],
      ["", 144],
    ]) {
      page.maxItems = entered;
      expect(stashPricesOf(config).maxItems).toBe(kept);
    }
  });

  it("keeps the search budget between 0 and 600", async () => {
    const config = configWith("Seller05#0005");
    const { page } = await renderPage(config);
    page.searchBudget = 700;
    expect(stashPricesOf(config).searchBudget).toBe(600);
    page.searchBudget = -3;
    expect(stashPricesOf(config).searchBudget).toBe(0);
  });

  it("asks for the account name only while it is empty", async () => {
    const text = "Set your account name on the Price check page.";

    expect((await renderPage(configWith(" "))).html).toContain(text);
    expect((await renderPage(configWith("Seller05#0005"))).html).not.toContain(
      text,
    );
  });

  it("asks for the kind and the place of the tab only while the picture does not show them", async () => {
    const config = configWith("Seller05#0005");
    const { html, detection } = await renderPage(config);
    expect(detection.quadTab).toBe(false);
    detection.quadTab = true;
    detection.folderTab = false;
    detection.controllerLayout = true;
    expect(stashPricesOf(config)).toMatchObject({
      quadTab: true,
      folderTab: false,
      controllerLayout: true,
    });
    const labels = ["Quad tab", "Tab in a folder", "Controller layout"];
    // The note of the most items to price names the quad tab too
    const checkboxes = (page: string) =>
      labels.filter((label) =>
        new RegExp(`${label}(<!--.*?-->)*</button>`).test(page),
      );
    expect(checkboxes(html)).toEqual(labels);

    runOn("Windows NT 10.0");
    const detected = (await renderPage(config)).html;
    expect(checkboxes(detected)).toEqual([]);
  });

  it("has the settings of the trade site's tab only while it reads that tab", async () => {
    runOn("Windows NT 10.0");
    const config = configWith("Seller05#0005");
    expect((await renderPage(config)).html).toContain("Stash tab name");

    config.alternativePricing = true;
    const { html } = await renderPage(config);
    expect(html).not.toContain("Stash tab name");
    expect(html).not.toContain("Refresh at most every");
  });

  it("sets the capture and the grid correction, each correction from -1000 to 1000", async () => {
    const config = configWith("Seller05#0005");
    const { html, detection } = await renderPage(config);

    expect(html).toContain("Detect tab automatically (Windows)");
    detection.captureEnabled = false;
    detection.gridUnit = "%";
    detection.gridLeft = 1.5;
    detection.gridTop = -2000;
    // An emptied number field gives an empty text
    detection.gridCell = "";
    expect(stashPricesOf(config)).toMatchObject({
      captureEnabled: false,
      gridCorrection: { unit: "%", left: 1.5, top: -1000, cell: 0 },
    });
  });

  it("turns each highlight off, and sets the trash threshold at 0 or more", async () => {
    const config = configWith("Seller05#0005");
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
    const config = configWith("Seller05#0005");
    const { html, detection } = await renderPage(config);

    expect(html).toMatch(/Cell size[\s\S]*Show grid/);
    detection.alignmentView = true;
    expect(stashPricesOf(config).alignmentView).toBe(true);
  });
});
