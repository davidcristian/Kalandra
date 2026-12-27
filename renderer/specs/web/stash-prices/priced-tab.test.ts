import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import type { Config } from "@/web/Config";
import type { StashReader } from "@/web/stash-prices/stash-reader";
import {
  stashPricesDefault,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";
import { copyOf, FakeTradeSite, SAVED } from "./fake-trade-site";

vi.mock("@/web/background/Leagues", async () => {
  const { shallowRef } = await import("vue");
  const selectedId = shallowRef("Standard");
  return { useLeagues: () => ({ selectedId }) };
});

const MINUTE = 60_000;

describe("the look for priced items in the tab", () => {
  let site: FakeTradeSite;
  let config: Config;
  let widget: StashPricesWidget;
  let reader: StashReader;
  let isPriced: { value: boolean };

  beforeEach(async () => {
    vi.useFakeTimers();
    // The reader, the look and the rate limiters are shared state of their modules
    vi.resetModules();
    widget = reactive({ ...stashPricesDefault(), wmId: 3, enabled: true });
    setupTests({
      accountName: "Seller05#0005",
      widgets: [
        reactive(priceCheckWidgetMock({ apiLatencySeconds: 2 })),
        widget,
      ],
    });
    site = new FakeTradeSite();
    site.listings = [];
    site.priced = [
      copyOf(SAVED[0], "a", "Dump"),
      copyOf(SAVED[1], "b", "kalandra"),
    ];
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(site.proxy);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    config = (await import("@/web/Config")).AppConfig();
    const { useStashReader } = await import(
      "@/web/stash-prices/use-stash-reader"
    );
    reader = useStashReader();
    const { usePricedTab } = await import("@/web/stash-prices/use-priced-tab");
    isPriced = usePricedTab();
  });

  afterEach(() => {
    reader.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Checks 10 seconds after the last check, since the site allows 3 searches in 5 seconds. */
  async function check() {
    await vi.advanceTimersByTimeAsync(10_000);
    await reader.checkNow();
    await nextTick();
    await vi.advanceTimersByTimeAsync(0);
  }

  it("searches the account without the filter for items without a price, and reads the newest 10", async () => {
    site.priced = Array.from({ length: 12 }, (_, at) =>
      copyOf(SAVED[0], `item-${at}`, at < 10 ? "Dump" : "kalandra"),
    );
    await check();

    expect(site.searches).toHaveLength(2);
    expect(site.searches[1].body).toEqual({
      query: {
        status: { option: "any" },
        filters: {
          trade_filters: { filters: { account: { input: "Seller05#0005" } } },
        },
      },
      sort: { indexed: "desc" },
    });
    expect(site.fetches.map((ids) => ids.length)).toEqual([10]);
    expect(isPriced.value).toBe(false);
  });

  it("finds the priced items of the user's tab, and not for another tab name", async () => {
    await check();
    expect(isPriced.value).toBe(true);

    widget.tabName = "Quad";
    expect(isPriced.value).toBe(false);
  });

  it("does not count a listing without a price", async () => {
    site.priced[1].listing.price = null;
    await check();
    expect(isPriced.value).toBe(false);
  });

  it("does not look while the tab has items without a price", async () => {
    site.listings = [copyOf(SAVED[2], "c", "kalandra")];
    await check();
    expect(site.searches).toHaveLength(1);
  });

  it("looks once per interval, and again at once for another tab", async () => {
    await check();
    await check();
    expect(site.searches).toHaveLength(3);

    await vi.advanceTimersByTimeAsync(10 * MINUTE);
    site.priced = [];
    await check();
    expect(site.searches).toHaveLength(5);
    expect(isPriced.value).toBe(false);

    widget.tabName = "Dump";
    await check();
    expect(site.searches).toHaveLength(7);
  });

  it("does not look over the search budget", async () => {
    site.searchesIn6Hours = 400;
    await check();
    expect(site.searches).toHaveLength(1);
  });

  it("lets a price check go first, and sends no fetch after stash prices turns off", async () => {
    const { proxy } = site;
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(async (...args) => {
      const answer = await proxy(...args);
      if (site.searches.length === 2) config.widgets[0].wmWants = "show";
      return answer;
    });
    await check();
    expect([site.searches.length, site.fetches.length]).toEqual([2, 0]);

    widget.enabled = false;
    config.widgets[0].wmWants = "hide";
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(site.fetches).toEqual([]);
  });

  it("logs a failed look, and the text stays as it was", async () => {
    const { proxy } = site;
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(async (...args) => {
      if (site.searches.length === 1) site.failure = { status: 500, body: "" };
      return await proxy(...args);
    });
    await check();
    expect(isPriced.value).toBe(false);
    expect(reader.state.status).toBe("waiting");
    expect(vi.mocked(console.warn).mock.calls[0][0]).toContain(
      "The look for priced items failed",
    );
  });
});
