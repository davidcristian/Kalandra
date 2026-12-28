import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";
import {
  makeConfigReactive,
  priceCheckWidgetMock,
  setupTests,
} from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import type { SearchState } from "@/web/expedition-prices/use-expedition-prices";
import { appraiserDefault, type AppraiserWidget } from "@/web/appraiser/widget";
import { stashPricesDefault } from "@/web/stash-prices/widget";
import { FakeTradeSite } from "./fake-trade-site";

const panel = vi.hoisted(() => ({
  rows: { value: [] as Array<{ search: string | null }> },
  calls: [] as Array<number | "drop">,
}));

vi.mock("@/web/expedition-prices/use-expedition-prices", async (original) => {
  const { shallowRef } = await import("vue");
  panel.rows = shallowRef<Array<{ search: string | null }>>([]);
  return {
    ...(await original<object>()),
    useExpeditionPrices: () => ({
      rows: panel.rows,
      searchRow: (row: number) => panel.calls.push(row),
      hide: () => {},
    }),
  };
});
vi.mock("@/web/expedition-prices/use-gem-pricer", () => ({
  useGemPricer: () => ({ dropQueue: () => panel.calls.push("drop") }),
}));
vi.mock("@/web/background/Leagues", async () => {
  const { shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  return { useLeagues: () => ({ selectedId }) };
});

describe("the searches of the Expedition gems", () => {
  let site: FakeTradeSite;
  let widget: AppraiserWidget;
  let priceCheck: { expeditionPrices?: boolean };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubGlobal("window", {
      innerWidth: 1920,
      innerHeight: 1080,
      devicePixelRatio: 1,
      addEventListener: () => {},
    });
    panel.calls = [];
    panel.rows.value = [];
    widget = reactive({ ...appraiserDefault(), wmId: 4, enabled: true });
    const check = reactive(priceCheckWidgetMock({ expeditionPrices: true }));
    priceCheck = check;
    const stash = reactive({ ...stashPricesDefault(), wmId: 3, enabled: true });
    setupTests({ widgets: [check, stash, widget] });
    makeConfigReactive();
    site = new FakeTradeSite();
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(site.proxy);
  });

  afterEach(async () => {
    (await import("@/web/appraiser/use-stash-reader")).useServerSwitch().stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Starts the searches with the server's switch read, and returns what shows a panel. */
  async function start() {
    const { useAppraiser } = await import("@/web/appraiser/use-appraiser");
    const { useServerSwitch } = await import(
      "@/web/appraiser/use-stash-reader"
    );
    useAppraiser();
    await useServerSwitch().check();
    return async (...searches: Array<SearchState | null>) => {
      panel.rows.value = searches.map((search) => ({ search }));
      await nextTick();
    };
  }

  it("start for each gem without a price, from the top, and not again for one that failed", async () => {
    const show = await start();
    await show("offer", null, "offer", "failed", "too-few");
    expect(panel.calls).toEqual([0, 2]);
  });

  it.each<[string, () => unknown]>([
    ["the user wants only clicks", () => (widget.enabled = false)],
    [
      "the Expedition prices are off",
      () => (priceCheck.expeditionPrices = false),
    ],
    ["the price overlay is off", () => (AppConfig().priceOverlay = false)],
    ["the server does not allow it", () => (site.switchFile = null)],
  ])("do not start while %s", async (_, change) => {
    change();
    const show = await start();
    await show("offer");
    expect(panel.calls).toEqual([]);
  });

  it("drop the gems that wait when the server turns them off", async () => {
    const show = await start();
    await show("offer");
    const { useServerSwitch } = await import(
      "@/web/appraiser/use-stash-reader"
    );
    site.switchFile = { status: 404, body: "" };
    await useServerSwitch().check();
    await nextTick();
    await show("offer", "offer");
    expect(panel.calls).toEqual([0, "drop"]);
  });

  it.each([
    [true, false],
    [false, true],
  ])(
    "take the focus of a controller from the game only when they need a click (in the background: %s)",
    async (enabled, takesFocus) => {
      widget.enabled = enabled;
      const show = await start();
      const { useControllerPrices } = await import(
        "@/web/screen-reading/use-controller-prices"
      );
      const { Host } = await import("@/web/background/IPC");
      const askedByController = useControllerPrices();
      vi.mocked(Host.sendEvent).mockClear();
      askedByController(true);
      await show("queued");
      const names = vi.mocked(Host.sendEvent).mock.calls.map(([e]) => e.name);
      expect(names.includes("OVERLAY->MAIN::focus-overlay")).toBe(takesFocus);
    },
  );
});
