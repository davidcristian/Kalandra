import { describe, expect, it, vi } from "vitest";
import { type ComponentPublicInstance, createSSRApp, reactive } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { AppConfig, type Config } from "@/web/Config";
import {
  type OverlayPrices,
  overlayPrices,
  priceOverlayModel,
  readLogModel,
  suggestedPriceModel,
} from "@/web/screen-reading/price-overlay";
import { init } from "@/web/i18n";
import type { Widget } from "@/web/overlay/widgets";
import General from "@/web/settings/general.vue";
import { findWidget } from "@/web/settings/utils";
import { listingSettings } from "@/web/stash-prices/picture-mode";
import {
  stashPricesDefault,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";

const NONE = { stash: false, expedition: false, ritual: false };
const ALL = { stash: true, expedition: true, ritual: true };
const SKIPPED = "menu::skip";

/** Returns a config with the price overlay on or off, the switches of `chosen` on, and the estimated value on. */
function configWith(
  priceOverlay: boolean,
  chosen: Partial<OverlayPrices> = {},
  { suggestedPrice = true, hasStashWidget = true } = {},
): Config {
  const { stash = false, expedition = false, ritual = false } = chosen;
  setupTests({
    priceOverlay,
    ritualPrices: ritual,
    widgets: [
      priceCheckWidgetMock({ expeditionPrices: expedition, suggestedPrice }),
      ...(hasStashWidget
        ? [Object.assign(stashPricesDefault(), { wmId: 3, enabled: stash })]
        : []),
    ],
  });
  return AppConfig();
}

const flagsOf = (config: Config) =>
  present(findWidget<StashPricesWidget>("stash-prices", config)).wmFlags;

describe("the switch of the price overlay", () => {
  it("leaves the prices with their own switch on, and none while it is off", () => {
    expect(overlayPrices(configWith(true, { ritual: true }))).toEqual({
      ...NONE,
      ritual: true,
    });
    expect(overlayPrices(configWith(false, ALL))).toEqual(NONE);
  });

  it("keeps the stash prices from searching the trade site while it is off", () => {
    configWith(false, ALL);
    expect(listingSettings().enabled).toBe(false);

    configWith(true, ALL);
    expect(listingSettings().enabled).toBe(true);
  });

  it("turns all prices on when none was chosen, with the button of stash prices", () => {
    const config = configWith(false);
    expect(flagsOf(config)).toContain(SKIPPED);

    priceOverlayModel(() => config).value = true;

    expect(overlayPrices(config)).toEqual(ALL);
    expect(flagsOf(config)).not.toContain(SKIPPED);
  });

  it("keeps the choices of the user when it goes off and on again", () => {
    const config = configWith(true, { stash: true, ritual: true });
    const model = priceOverlayModel(() => config);
    model.value = true;
    expect(flagsOf(config)).not.toContain(SKIPPED);

    model.value = false;
    expect(overlayPrices(config)).toEqual(NONE);
    expect(flagsOf(config)).toContain(SKIPPED);

    model.value = true;
    expect(overlayPrices(config)).toEqual({ ...ALL, expedition: false });
    expect(flagsOf(config)).not.toContain(SKIPPED);
  });

  it("does not turn stash prices on without the estimated value, or for a user who chose others", () => {
    const noEstimate = configWith(false, {}, { suggestedPrice: false });
    priceOverlayModel(() => noEstimate).value = true;
    expect(overlayPrices(noEstimate)).toEqual({ ...ALL, stash: false });
    expect(flagsOf(noEstimate)).toContain(SKIPPED);

    const onlyRitual = configWith(false, { ritual: true });
    priceOverlayModel(() => onlyRitual).value = true;
    expect(overlayPrices(onlyRitual)).toEqual({ ...NONE, ritual: true });
    expect(flagsOf(onlyRitual)).toContain(SKIPPED);
  });

  it("works in a config without the stash prices widget", () => {
    const config = configWith(false, {}, { hasStashWidget: false });
    priceOverlayModel(() => config).value = true;

    expect(overlayPrices(config)).toEqual({ ...ALL, stash: false });
  });
});

describe("the estimated value setting", () => {
  it("turns the price overlay off with it, and not on again, and keeps which prices are chosen", () => {
    const config = reactive(configWith(true, ALL));
    const estimate = suggestedPriceModel(() => config);
    expect(estimate.value).toBe(true);

    estimate.value = false;
    expect(estimate.value).toBe(false);
    expect(config.priceOverlay).toBe(false);
    expect(flagsOf(config)).toContain(SKIPPED);

    estimate.value = true;
    expect(config.priceOverlay).toBe(false);
    priceOverlayModel(() => config).value = true;
    expect(overlayPrices(config)).toEqual(ALL);
  });
});

describe("the setting that lets main read the game's log", () => {
  it("turns the price overlay off with it, and not on again", () => {
    const config = configWith(true, ALL);
    const readLog = readLogModel(() => config);
    readLog.value = true;
    expect(config).toMatchObject({ readClientLog: true, priceOverlay: true });

    readLog.value = false;
    expect(config).toMatchObject({ readClientLog: false, priceOverlay: false });
    expect(flagsOf(config)).toContain(SKIPPED);

    readLog.value = true;
    expect(config).toMatchObject({ readClientLog: true, priceOverlay: false });
  });

  it("is the one that the General page changes", async () => {
    const config = configWith(true, ALL);
    config.readClientLog = true;
    const menu: Widget = {
      wmId: 8,
      wmType: "menu",
      wmTitle: "",
      wmWants: "hide",
      wmZorder: null,
      wmFlags: [],
    };
    const library = { ...menu, wmId: 9, wmType: "library" };
    config.widgets.push(menu, library);
    type Page = ComponentPublicInstance & { readClientLog: boolean };
    let model: Page | undefined;
    const app = createSSRApp(General, { config });
    app.mixin({
      created(this: ComponentPublicInstance) {
        if ("readClientLog" in this) model = this as Page;
      },
    });
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    await renderToString(app.use(await init("en")));
    vi.unstubAllGlobals();

    present(model).readClientLog = false;
    expect(config.priceOverlay).toBe(false);
  });
});
