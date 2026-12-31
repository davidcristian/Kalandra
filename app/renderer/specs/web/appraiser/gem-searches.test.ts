import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive, shallowRef } from "vue";
import {
  makeConfigReactive,
  priceCheckWidgetMock,
  setupTests,
} from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import type { SearchState } from "@/web/expedition-prices/use-expedition-prices";
import { appraiserDefault, type AppraiserWidget } from "@/web/appraiser/widget";
import { stashPricesDefault } from "@/web/stash-prices/widget";
import { FakeSavedPrices } from "@specs/web/saved-prices/fake-saved-prices";
import { FakeTradeSite } from "./fake-trade-site";

const panel = vi.hoisted(() => ({
  rows: { value: [] as Array<{ search: string | null }> },
  calls: [] as Array<number | "drop">,
  askedBy: new Set<string>(),
  /** The prices that rows show without a search, by their gem. */
  settled: [] as Array<[string, string]>,
}));
/** Shows another state of the search in one row. */
function showAt(row: number, search: string | null) {
  panel.rows.value = panel.rows.value.map((shown, index) =>
    index === row ? { search } : shown,
  );
}
const gemOf = (row: number) => ({ name: `Gem ${row}`, level: 20 });

vi.mock("@/web/expedition-prices/use-expedition-prices", async (original) => {
  return {
    ...(await original<object>()),
    useExpeditionPrices: () => ({
      rows: panel.rows,
      gemOf,
      searchRow: (row: number, askedBy: string) => {
        panel.calls.push(row);
        panel.askedBy.add(askedBy);
        showAt(row, "queued");
      },
      hide: () => {},
    }),
  };
});
vi.mock("@/web/expedition-prices/use-gem-pricer", () => ({
  useGemPricer: () => ({
    dropQueue: () => panel.calls.push("drop"),
    isQueued: () => false,
    settle: ({ name }: { name: string }, { status }: { status: string }) => {
      panel.settled.push([name, status]);
      showAt(Number(name.slice("Gem ".length)), null);
    },
  }),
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
    panel.askedBy.clear();
    panel.settled = [];
    // The searches of the tests before still watch their own rows
    panel.rows = shallowRef([]);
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
    await show("upcoming", null, "upcoming", "failed", "too-few");
    expect(panel.calls).toEqual([0, 2]);
    expect([...panel.askedBy]).toEqual(["appraiser"]);
  });

  describe("with the prices of the user's account", () => {
    let main: FakeSavedPrices;

    beforeEach(async () => {
      Object.assign(priceCheck, { savedPrices: true, savedPriceHours: 6 });
      const { Host } = await import("@/web/background/IPC");
      Host.account.value = { status: "signed-in", account: null };
      main = new FakeSavedPrices();
      Object.assign(window, { fetch: main.fetch });
    });
    afterEach(async () => {
      const { Host } = await import("@/web/background/IPC");
      Host.account.value = { status: "signed-out", failed: false };
    });

    async function save(row: number) {
      const { itemName } = await import("@/web/saved-prices/saved-prices");
      const price = { kind: "too-few" } as const;
      main.prices.set(itemName("Standard", `Gem ${row}|20|`), price);
    }

    it("start only for the gems without one", async () => {
      await save(0);
      const show = await start();
      await show("upcoming", "upcoming", null, "upcoming");
      await vi.waitFor(() => expect(panel.calls).toEqual([1, 3]));
      expect(panel.settled).toEqual([["Gem 0", "too-few"]]);
      expect(main.asked[0].items).toHaveLength(3);
    });

    it("start for all when the website does not help", async () => {
      main.isDown = true;
      const show = await start();
      await show("upcoming", "upcoming");
      await vi.waitFor(() => expect(panel.calls).toEqual([0, 1]));
    });

    it("start for none when the panel closed meanwhile", async () => {
      let release = () => {};
      main.hold = new Promise((resolve) => (release = resolve));
      const show = await start();
      await show("upcoming");
      await show();
      release();
      await vi.advanceTimersByTimeAsync(1);
      expect(panel.calls).toEqual([]);
    });

    it("drop a price of the league before", async () => {
      await save(0);
      let release = () => {};
      main.hold = new Promise((resolve) => (release = resolve));
      const show = await start();
      await show("upcoming");
      const { useLeagues } = await import("@/web/background/Leagues");
      const { selectedId } = useLeagues();
      Object.assign(selectedId, { value: "Hardcore" });
      release();
      await vi.waitFor(() => expect(panel.calls).toEqual([0]));
      expect(panel.settled).toEqual([]);
    });
  });

  it.each<[string, () => unknown]>([
    ["the user wants only clicks", () => (widget.enabled = false)],
    [
      "the Expedition prices are off",
      () => (priceCheck.expeditionPrices = false),
    ],
    ["the price overlay is off", () => (AppConfig().priceOverlay = false)],
    ["the server does not allow it", () => (site.switchFile = null)],
  ])("need a click while %s", async (_, change) => {
    change();
    const show = await start();
    const { areGemsRunning } = await import("@/web/appraiser/gems");
    expect(areGemsRunning()).toBe(false);
    await show("offer");
    expect(panel.calls).toEqual([]);
  });

  it("drop the gems that wait when the server turns them off", async () => {
    const show = await start();
    await show("upcoming");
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
