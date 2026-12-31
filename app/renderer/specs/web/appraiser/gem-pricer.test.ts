import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import {
  sentSamples,
  signIn,
} from "@specs/web/price-check/sharing/fake-trade-site";
import { HELD_MS } from "@/web/stash-prices/search-queue";
import { VALID_MS } from "@/web/appraiser/server-switch";
import { appraiserDefault, type AppraiserWidget } from "@/web/appraiser/widget";
import { FakeSavedPrices } from "@specs/web/saved-prices/fake-saved-prices";
import { FakeTradeSite } from "./fake-trade-site";

vi.mock("@/web/background/Leagues", async (importOriginal) => {
  const { computed, shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  const selected = computed(() => ({
    id: selectedId.value,
    realm: "pc-ggg",
    isPopular: false,
  }));
  return {
    ...(await importOriginal<object>()),
    useLeagues: () => ({ selectedId, selected }),
  };
});

const NOVA = { name: "Frostflame Nova", level: 20 };

describe("a gem searched by the appraiser", () => {
  let site: FakeTradeSite;
  let widget: AppraiserWidget;

  beforeEach(async () => {
    vi.useFakeTimers();
    // The rate limiters and the switch are shared state of their modules
    vi.resetModules();
    widget = { ...appraiserDefault(), wmId: 4, enabled: true };
    setupTests({
      widgets: [
        priceCheckWidgetMock({ apiLatencySeconds: 2, expeditionPrices: true }),
        widget,
      ],
    });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    (await import("@/web/parser-settings")).connectParserSettings();
    (await import("@/web/background/TradeData")).connectTradeLists();
    await (await import("@/assets/data")).init("en");
    site = new FakeTradeSite();
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(site.proxy);
    vi.mocked(Host.sendEvent).mockClear();
  });

  afterEach(async () => {
    const module = await import("@/web/appraiser/use-stash-reader");
    module.useServerSwitch().stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Asks for a gem as the appraiser does while it is on, and else as a click does. */
  async function ask() {
    const { useServerSwitch } = await import(
      "@/web/appraiser/use-stash-reader"
    );
    await useServerSwitch().check();
    const { useGemPricer } = await import(
      "@/web/expedition-prices/use-gem-pricer"
    );
    const pricer = useGemPricer();
    pricer.ask({ ...NOVA, askedBy: widget.enabled ? "appraiser" : "click" });
    await vi.advanceTimersByTimeAsync(HELD_MS);
    return pricer;
  }

  it.each([
    [true, "appraiser", []],
    [false, "main", ["expedition"]],
  ])(
    "is sent with the pricing on: %s, as %s, and shared as %j",
    async (enabled, sender, sources) => {
      const { Host } = await import("@/web/background/IPC");
      signIn(Host);
      widget.enabled = enabled;
      await ask();
      expect(site.senders).toEqual([sender]);
      expect(sentSamples(Host).map(({ source }) => source)).toEqual(sources);
    },
  );

  it.each([
    ["appraiser", "appraiser", [], 1],
    ["click", "main", ["expedition"], 0],
  ] as const)(
    "that waits is still one of the %s when the pricing changes before its search",
    async (askedBy, sender, sources, saved) => {
      const { Host } = await import("@/web/background/IPC");
      signIn(Host);
      const { AppConfig } = await import("@/web/Config");
      const check = AppConfig().widgets[0];
      Object.assign(check, { savedPrices: true, wmWants: "show" });
      const main = new FakeSavedPrices();
      vi.stubGlobal("window", { fetch: main.fetch });
      const { useServerSwitch } = await import(
        "@/web/appraiser/use-stash-reader"
      );
      const { useGemPricer } = await import(
        "@/web/expedition-prices/use-gem-pricer"
      );
      const { areGemsRunning } = await import("@/web/appraiser/gems");
      if (askedBy === "appraiser") await useServerSwitch().check();
      const wasRunning = areGemsRunning();
      useGemPricer().ask({ ...NOVA, askedBy });
      // The computer sleeps until the server's answer is too old, or the server turns the pricing on
      if (wasRunning) vi.setSystemTime(Date.now() + VALID_MS);
      else await useServerSwitch().check();
      expect(areGemsRunning()).toBe(!wasRunning);

      Object.assign(check, { wmWants: "hide" });
      await vi.advanceTimersByTimeAsync(HELD_MS);
      vi.unstubAllGlobals();
      Host.account.value = { status: "signed-out", failed: false };
      expect(site.senders).toEqual([sender]);
      expect(sentSamples(Host).map(({ source }) => source)).toEqual(sources);
      expect(main.prices.size).toBe(saved);
    },
  );

  it.each([
    [true, true, 1],
    [false, true, 0],
    [true, false, 0],
  ])(
    "is saved in the account only without a click (on: %s) and when the user wants it (%s)",
    async (enabled, savedPrices, count) => {
      widget.enabled = enabled;
      const { AppConfig } = await import("@/web/Config");
      Object.assign(AppConfig().widgets[0], { savedPrices });
      const { Host } = await import("@/web/background/IPC");
      Host.account.value = { status: "signed-in", account: null };
      const main = new FakeSavedPrices();
      vi.stubGlobal("window", { fetch: main.fetch });
      const pricer = await ask();
      vi.unstubAllGlobals();
      Host.account.value = { status: "signed-out", failed: false };
      expect(pricer.priceOf(NOVA)).toEqual({ status: "too-few" });
      expect([...main.prices.values()]).toEqual(
        Array(count).fill({ kind: "too-few" }),
      );
      expect([...main.prices.keys()].join()).toContain(
        count ? "Frostflame Nova|20|" : "",
      );
    },
  );

  it.each([
    [true, 0],
    [false, 1],
  ])(
    "waits over the budget, which does not count for a clicked one (on: %s)",
    async (enabled, searches) => {
      Object.assign(widget, { enabled, searchBudget: 0 });
      const pricer = await ask();
      expect(site.searches).toHaveLength(searches);
      expect(pricer.state.paused).toBe(enabled ? "budget-reached" : null);
    },
  );

  it("waits while the tab is read", async () => {
    const { useStashReader } = await import("@/web/appraiser/use-stash-reader");
    useStashReader().state.status = "checking";
    expect((await ask()).state.paused).toBe("reading");
  });

  it.each([
    [true, 1],
    [false, 0],
  ])(
    "tells that the site blocks these searches when it refuses one (on: %s)",
    async (enabled, blocks) => {
      widget.enabled = enabled;
      site.failure = { status: 403, body: "<html></html>" };
      await ask();
      const { queueBlocks } = await import("@/web/appraiser/queue-block");
      expect(queueBlocks.value).toBe(blocks);
    },
  );
});
