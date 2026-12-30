import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { splitGroup } from "@/web/appraiser/full-read";
import type { ReaderSettings } from "@/web/appraiser/reader-settings";
import type * as Reader from "@/web/appraiser/stash-reader";
import {
  copyOf,
  FakeTradeSite,
  SAVED,
  type SavedResult,
} from "./fake-trade-site";

const TAB = "kalandra";
const MINUTE = 60_000;
const INTERVAL = 10 * MINUTE;

/** Returns `count` listings in `tab`, newest first, each with what `itemOf` gives its item. */
function make(
  prefix: string,
  count: number,
  tab: string,
  itemOf: (at: number) => Record<string, unknown> = () => ({}),
): SavedResult[] {
  return Array.from({ length: count }, (_, at) => {
    const saved = copyOf(SAVED[0], `${prefix}-${at}`, tab);
    Object.assign(saved.item, { category: "weapon", ilvl: 82 }, itemOf(at));
    const age = make.next++;
    saved.listing.indexed = new Date(
      Date.UTC(2026, 0, 1) - age * 1000,
    ).toISOString();
    delete saved.listing.price;
    return saved;
  });
}
make.next = 0;

describe("reading more listings than one search returns", () => {
  let site: FakeTradeSite;
  let settings: ReaderSettings;
  let priceCheckShown: boolean;
  let reader: Reader.StashReader;

  beforeEach(async () => {
    vi.useFakeTimers();
    // The rate limiters are shared state of their module, so each test imports new ones
    vi.resetModules();
    setupTests({ widgets: [priceCheckWidgetMock({ apiLatencySeconds: 2 })] });
    make.next = 0;
    site = new FakeTradeSite();
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(site.proxy);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { createStashReader } = await import("@/web/appraiser/stash-reader");
    settings = {
      enabled: true,
      tabName: TAB,
      intervalMinutes: 10,
      searchPace: 40,
      searchBudget: 400,
      maxItems: 0,
    };
    priceCheckShown = false;
    reader = createStashReader({
      settings: () => settings,
      accountName: () => "Seller05#0005",
      leagueId: () => "Standard",
      priceCheckShown: () => priceCheckShown,
    });
  });

  afterEach(() => {
    reader.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function run(check: Promise<void>, ms: number) {
    await vi.advanceTimersByTimeAsync(ms);
    await check;
  }

  const checkNow = () => run(reader.checkNow(), 2 * MINUTE);
  const readAll = () => run(reader.readAll(), 60 * MINUTE);
  const shownIds = () => reader.state.listings.map(({ id }) => id);
  const idsOf = (listings: SavedResult[]) => listings.map(({ id }) => id);

  /** Puts new listings before the ones the account has. */
  function list(...added: SavedResult[]) {
    site.listings = [...added, ...site.listings];
  }

  /** Reads 40 items of the tab, then pushes them out of the newest 50 with 200 items of another tab. */
  async function pushOut() {
    const other = make("other", 200, "Dump", (at) => ({
      ilvl: 60 + (at % 20),
    }));
    site.listings = make("mine", 40, TAB);
    await checkNow();
    list(...other);
    await vi.advanceTimersByTimeAsync(INTERVAL);
    site.fetches = [];
  }

  it("keeps the tab's items that newer listings push out of the search, and reads their places again", async () => {
    await pushOut();
    site.listings[205].listing.stash = { name: TAB, x: 9, y: 9 };
    await checkNow();

    expect(shownIds()).toEqual(idsOf(site.listings.slice(200)));
    expect(reader.state.listings[5]).toMatchObject({ x: 9, y: 9 });
    expect(site.fetches.flat()).toHaveLength(90);
    expect(reader.state).toMatchObject({ total: 240, read: 90 });
  });

  describe("when the site leaves out the newest listings of a large account", () => {
    const mine = () => make("mine", 45, TAB);
    const others = () =>
      make("other", 200, "Dump", (at) => ({ ilvl: 60 + (at % 20) }));
    const gems = (tab: string) =>
      make("gem", 3, tab, () => ({ category: "gem.supportgem", ilvl: 0 }));

    beforeEach(() => {
      site.leftOut = 60;
    });

    it("finds the items in the tab with a second search, for items with a level", async () => {
      site.listings = [...mine(), ...others()];
      await checkNow();

      expect(shownIds()).toEqual(idsOf(site.listings.slice(0, 45)));
      expect(site.searches).toHaveLength(2);
      expect(site.fetches.flat()).toHaveLength(50);
      expect(reader.state).toMatchObject({ status: "waiting", hasMore: true });
    });

    it("keeps the gems that a full read found, also when the newest search has every other item", async () => {
      site.listings = [...gems(TAB), ...mine()];
      site.leftOut = 5;
      await readAll();
      expect(shownIds()).toHaveLength(48);

      await vi.advanceTimersByTimeAsync(INTERVAL);
      await checkNow();
      expect(shownIds()).toHaveLength(48);
    });

    it("reads every item of the account when asked, also those that the first search does not count", async () => {
      site.listings = [...mine(), ...gems(TAB), ...make("old", 30, TAB)];
      site.leftOut = 40;
      await readAll();
      expect(new Set(shownIds())).toEqual(new Set(idsOf(site.listings)));
    });

    it("waits for the price check before the second search", async () => {
      site.listings = [...mine(), ...others()];
      const check = reader.checkNow();
      priceCheckShown = true;
      await vi.advanceTimersByTimeAsync(MINUTE);
      expect(site.searches).toHaveLength(1);
      expect(reader.state.status).toBe("price-check-open");
      priceCheckShown = false;
      await run(check, MINUTE);
      expect(shownIds()).toHaveLength(45);
    });
  });

  it("forgets an older item that was sold, removed, priced or moved to another tab", async () => {
    await pushOut();
    const [sold, , priced, moved] = site.listings.slice(200);
    Object.assign(sold, { gone: true });
    site.listings.splice(201, 1);
    priced.listing.price = { type: "~b/o", amount: 1, currency: "divine" };
    moved.listing.stash.name = "Dump";
    await checkNow();

    expect(shownIds()).toEqual(idsOf(site.listings.slice(203)));
    expect(shownIds()).toHaveLength(36);
  });

  it("forgets older listings of other tabs, never the tab's, once the account has fewer than it keeps", async () => {
    await pushOut();
    await readAll();
    expect(reader.state.read).toBe(240);
    // 100 of the other tab's older listings leave the account
    site.listings.splice(60, 100);
    await checkNow();
    expect(reader.state).toMatchObject({ total: 140, read: 140 });
    expect(shownIds()).toHaveLength(40);

    // 10 of these are not in the newest 50, so they count as not loaded
    list(...make("new", 60, "Dump"));
    await checkNow();
    expect(reader.state).toMatchObject({ total: 200, read: 190 });
  });

  it("reads at most 50 older items again in a quick check, those read longest ago first", async () => {
    site.listings = make("mine", 230, TAB, (at) => ({ ilvl: 60 + (at % 20) }));
    await readAll();
    expect(shownIds()).toHaveLength(230);
    await vi.advanceTimersByTimeAsync(INTERVAL);

    site.fetches = [];
    reader.tabOpened();
    await vi.advanceTimersByTimeAsync(4 * MINUTE);
    const older = site.fetches.flat().filter((id) => {
      return !idsOf(site.listings.slice(0, 50)).includes(id);
    });
    expect(older).toHaveLength(150);
    expect(new Set(older).size).toBe(150);
  });

  it("reads an account of up to 100 listings with one more search, and only once", async () => {
    site.listings = make("mine", 100, TAB);
    await checkNow();
    expect(shownIds()).toEqual(idsOf(site.listings));
    expect(site.searches).toHaveLength(2);

    await checkNow();
    expect(site.searches).toHaveLength(3);
  });

  it("reads every listing when the user asks, at the levels and categories that split them", async () => {
    site.listings = [
      ...make("map", 130, TAB, (at) => ({ ilvl: 80 + (at % 3) })),
      ...make("ring", 110, "Rings", (at) => ({
        category: at % 2 ? "accessory" : "jewel",
      })),
      ...make("gem", 120, TAB, (at) => ({
        category: at % 2 ? "gem.activegem" : "gem.supportgem",
        ilvl: 0,
      })),
      ...make("rune", 210, TAB, (at) => ({
        category: "currency.rune",
        ilvl: 0,
        stackSize: 1 + (at % 30),
      })),
    ];
    await checkNow();
    expect(reader.state).toMatchObject({ total: 570, read: 50 });

    await readAll();
    expect(reader.state).toMatchObject({
      status: "waiting",
      total: 570,
      read: 570,
      hasMore: true,
    });
    expect(shownIds()).toEqual(
      idsOf(site.listings.filter(({ listing }) => listing.stash.name === TAB)),
    );
  });

  it("splits a group whose two ends return the same listings, since they have one time", async () => {
    site.isTied = true;
    site.listings = make("mine", 90, TAB, (at) => ({ ilvl: 60 + (at % 20) }));
    await checkNow();
    expect(reader.state).toMatchObject({ total: 90, read: 87 });
    expect(site.searches).toHaveLength(2);

    await readAll();
    expect(reader.state).toMatchObject({ total: 90, read: 90 });
  });

  it("sends at most one search in 15 seconds and one fetch in 4 while it reads all", async () => {
    site.listings = make("mine", 300, TAB, (at) => ({ ilvl: 60 + (at % 20) }));
    const sent: Array<["search" | "fetch", number]> = [];
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(async (url, init) => {
      sent.push([url.includes("/search/") ? "search" : "fetch", Date.now()]);
      return await site.proxy(url, init);
    });
    await readAll();

    const gaps = (kind: string, from: number) => {
      const times = sent.filter(([name]) => name === kind).map(([, at]) => at);
      return times.slice(from + 1).map((at, idx) => at - times[idx + from]);
    };
    expect(gaps("search", 0).length).toBeGreaterThan(3);
    expect(Math.min(...gaps("search", 0))).toBeGreaterThanOrEqual(15_000);
    // The first 5 fetches are those of every check
    expect(Math.min(...gaps("fetch", 4))).toBeGreaterThanOrEqual(4000);
    expect(site.fetches.flat()).toHaveLength(300);
  });

  it("stops reading all at the search budget and keeps what it read", async () => {
    site.listings = make("mine", 300, TAB, (at) => ({ ilvl: 60 + (at % 20) }));
    site.afterFetch = () => {
      if (site.searches.length === 3) site.searchesIn6Hours = 400;
    };
    await readAll();

    expect(site.searches).toHaveLength(4);
    expect(reader.state.status).toBe("budget-reached");
    expect(reader.state.nextCheckAt).toBeNull();
    expect(reader.state.read).toBeGreaterThan(50);
    expect(reader.state.read).toBeLessThan(300);
  });

  it("waits with reading all while the price check is open", async () => {
    site.listings = make("mine", 230, TAB, (at) => ({ ilvl: 60 + (at % 20) }));
    const done = reader.readAll();
    await vi.advanceTimersByTimeAsync(20_000);
    priceCheckShown = true;
    await vi.advanceTimersByTimeAsync(MINUTE);
    const searches = site.searches.length;
    const fetches = site.fetches.length;
    await vi.advanceTimersByTimeAsync(3 * MINUTE);
    expect(reader.state.status).toBe("price-check-open");
    expect(site.searches).toHaveLength(searches);
    expect(site.fetches).toHaveLength(fetches);

    priceCheckShown = false;
    await run(done, 30 * MINUTE);
    expect(reader.state.read).toBe(230);
  });

  it("counts the listings it cannot reach, more than 100 of one level and category", async () => {
    site.listings = make("mine", 230, TAB);
    await readAll();

    expect(reader.state).toMatchObject({ total: 230, read: 100 });
    expect(reader.state.status).toBe("waiting");
  });

  it("keeps the newest items up to the setting, and more at once when it changes", async () => {
    settings.maxItems = 30;
    site.listings = make("mine", 45, TAB);
    await checkNow();
    expect(shownIds()).toEqual(idsOf(site.listings.slice(0, 30)));
    expect(reader.state).toMatchObject({ isCut: true, hasMore: false });

    settings.maxItems = 40;
    reader.refresh();
    expect(shownIds()).toHaveLength(40);
    settings.maxItems = 45;
    reader.refresh();
    expect(shownIds()).toHaveLength(45);
    expect(reader.state.isCut).toBe(false);
    expect(site.searches).toHaveLength(1);
  });

  it("stops reading all once the tab has as many items as the setting", async () => {
    settings.maxItems = 144;
    site.listings = make("mine", 400, TAB, (at) => ({ ilvl: 60 + (at % 20) }));
    await readAll();

    expect(shownIds()).toHaveLength(144);
    expect(reader.state).toMatchObject({ status: "waiting", hasMore: false });
    expect(reader.state.read).toBeGreaterThanOrEqual(144);
    expect(reader.state.read).toBeLessThan(200);
  });

  it("ends when a search returns a total without ids", async () => {
    site.listings = make("mine", 230, TAB);
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(async (url, init) => {
      return String(init?.body).includes("type_filters")
        ? new Response(JSON.stringify({ id: "q", result: [], total: 5000 }))
        : await site.proxy(url, init);
    });
    await readAll();

    expect(reader.state.status).toBe("waiting");
    expect(reader.state.read).toBe(50);
  });
});

describe("splitGroup", () => {
  const known = (levels: number[], stacks: number[] = []) => ({
    levels,
    stacks,
  });

  it("splits at the middle of the known levels, and always into two parts", () => {
    expect(
      splitGroup({ levels: [1, 100] }, known([0, 12, 79, 80, 81, 82, NaN])),
    ).toEqual([{ levels: [1, 80] }, { levels: [81, 100] }]);
    expect(splitGroup({ levels: [81, 82] }, known([82, 82]))).toEqual([
      { levels: [81, 81] },
      { levels: [82, 82] },
    ]);
    expect(splitGroup({ levels: [1, 10] }, known([82]))).toEqual([
      { levels: [1, 5] },
      { levels: [6, 10] },
    ]);
  });

  it("splits currency by its stack size, down to one size", () => {
    const category = "currency";
    expect(
      splitGroup({ category, stacks: [1, 5000] }, known([], [1, 1, 2, 9, 40])),
    ).toEqual([
      { category, stacks: [1, 2] },
      { category, stacks: [3, 5000] },
    ]);
    expect(splitGroup({ category, stacks: [1, 1] }, known([]))).toBeNull();
  });

  it("does not split a category at one level", () => {
    expect(
      splitGroup({ category: "map", levels: [82, 82] }, known([])),
    ).toBeNull();
  });
});
