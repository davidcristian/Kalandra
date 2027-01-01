import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import { NO_LINK } from "@ipc/browser-link";
import type { IpcEvent } from "@ipc/types";
import type * as Common from "@/web/price-check/trade/common";
import type * as Reader from "@/web/appraiser/stash-reader";
import type { ReaderSettings } from "@/web/appraiser/reader-settings";
import type { StashListing } from "@/web/appraiser/stash-listings";
import { copyOf, FakeTradeSite, SAVED, TOO_COMPLEX } from "./fake-trade-site";

// In the saved listings, the tab named "5" holds three items and "1 Alchem" two
const TAB = "5";
const IN_TAB = SAVED.filter((saved) => saved.listing.stash.name === TAB).map(
  (saved) => saved.id,
);
const IN_ALCHEM = SAVED.filter(
  (saved) => saved.listing.stash.name === "1 Alchem",
).map((saved) => saved.id);
const INTERVAL = 10 * 60_000;
const RETRY = 30_000;
const QUICK_MS = 60_000;
const CONNECTED = { ...NO_LINK, isConnected: true };

function ids(listings: StashListing[]): string[] {
  return listings.map((listing) => listing.id);
}

describe("the stash tab reader", () => {
  let site: FakeTradeSite;
  let common: typeof Common;
  let link: { value: typeof NO_LINK };
  let app: {
    settings: ReaderSettings;
    accountName: string;
    leagueId: string | undefined;
    priceCheckShown: boolean;
  };
  let reader: Reader.StashReader;
  let mainLog: string[];

  beforeEach(async () => {
    vi.useFakeTimers();
    // The rate limiters are shared state of their module, so each test imports new ones
    vi.resetModules();
    setupTests({ widgets: [priceCheckWidgetMock({ apiLatencySeconds: 2 })] });
    site = new FakeTradeSite();
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(site.proxy);
    link = Host.browserLink;
    mainLog = [];
    vi.mocked(Host.sendEvent).mockImplementation((event: IpcEvent) => {
      if (event.name === "CLIENT->MAIN::log-entry") {
        mainLog.push(`${event.payload.level} ${event.payload.message}`);
      }
    });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    common = await import("@/web/price-check/trade/common");
    const { createStashReader } = await import("@/web/appraiser/stash-reader");
    app = {
      settings: {
        enabled: true,
        tabName: TAB,
        intervalMinutes: 10,
        searchPace: 40,
        searchBudget: 400,
        maxItems: 0,
      },
      accountName: " Seller05#0005 ",
      leagueId: "Standard",
      priceCheckShown: false,
    };
    reader = createStashReader({
      settings: () => app.settings,
      accountName: () => app.accountName,
      leagueId: () => app.leagueId,
      priceCheckShown: () => app.priceCheckShown,
    });
  });

  afterEach(() => {
    reader.stop();
    link.value = NO_LINK;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Clicks Check now and runs the timers for `ms` before it waits for the check to end. */
  async function checkNow(ms = 0) {
    const done = reader.checkNow();
    await vi.advanceTimersByTimeAsync(ms);
    await done;
  }

  /** Enters a hideout after `ms`, and runs the check that it starts. */
  async function nextHideout(ms = INTERVAL) {
    await vi.advanceTimersByTimeAsync(ms);
    reader.enterHideout();
    await vi.advanceTimersByTimeAsync(0);
  }

  it("searches the account's listings without a price, newest first", async () => {
    await checkNow();

    expect(site.searches).toEqual([
      {
        url: "www.pathofexile.com/api/trade2/search/Standard",
        method: "POST",
        body: {
          query: {
            status: { option: "any" },
            filters: {
              trade_filters: {
                filters: {
                  account: { input: "Seller05#0005" },
                  sale_type: { option: "unpriced" },
                },
              },
            },
          },
          sort: { indexed: "desc" },
        },
      },
    ]);
  });

  it("sends its search and fetches as the appraiser", async () => {
    await checkNow(60_000);

    expect(site.searches.length).toBeGreaterThan(0);
    expect(site.fetches.length).toBeGreaterThan(0);
    expect(new Set(site.senders)).toEqual(new Set(["appraiser"]));
  });

  it("names each tab that holds a listing once, in the order of the search", async () => {
    site.listings = [
      copyOf(SAVED[0], "a", "Rings"),
      copyOf(SAVED[1], "b", TAB),
      copyOf(SAVED[2], "c", "Rings"),
      copyOf(SAVED[3], "d", "Dump"),
    ];
    await checkNow();
    expect(reader.state.tabs).toEqual(["Rings", TAB, "Dump"]);

    site.listings = [];
    await checkNow();
    expect(reader.state.tabs).toEqual([]);

    site.listings = [copyOf(SAVED[0], "a", "Rings")];
    await checkNow();
    app.settings.enabled = false;
    reader.refresh();
    expect(reader.state.tabs).toEqual([]);
  });

  it("fetches the ids 10 at a time and keeps the listings of the tab, in the order of the search", async () => {
    await checkNow();

    expect(site.fetches.map((fetch) => fetch.length)).toEqual([10, 10, 1]);
    expect(site.fetches.flat()).toEqual(SAVED.map((saved) => saved.id));
    expect(ids(reader.state.listings)).toEqual(IN_TAB);
    const [first] = reader.state.listings;
    expect({ ...first, raw: undefined }).toEqual({
      id: IN_TAB[0],
      itemId: IN_TAB[0],
      name: "Hate Core",
      typeLine: "Cannonade Crossbow",
      baseType: "Cannonade Crossbow",
      rarity: "Rare",
      stashName: TAB,
      x: 0,
      y: 2,
      w: 2,
      h: 4,
      indexed: "2025-12-29T21:58:28Z",
      readAt: Date.now(),
      raw: undefined,
    });
    expect(first.raw).toEqual(SAVED.find((saved) => saved.id === IN_TAB[0]));
    expect(reader.state).toMatchObject({
      status: "waiting",
      error: null,
      total: 21,
      read: 21,
      lastCheckAt: Date.now(),
      nextCheckAt: null,
    });
  });

  it("checks again in the first hideout after the interval and fetches every id again, so a moved item's place follows", async () => {
    await checkNow();
    site.listings.unshift(
      copyOf(SAVED[0], "new-in-tab", TAB),
      copyOf(SAVED[1], "new-elsewhere", "other"),
    );
    const moved = site.listings.find((saved) => saved.id === IN_TAB[2]);
    if (moved) moved.listing.stash = { name: TAB, x: 4, y: 7 };
    site.fetches = [];

    await nextHideout(INTERVAL - 1);
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(site.searches).toHaveLength(1);
    await nextHideout(0);

    expect(site.searches).toHaveLength(2);
    expect(site.fetches.map((fetch) => fetch.length)).toEqual([10, 10, 3]);
    expect(ids(reader.state.listings)).toEqual(["new-in-tab", ...IN_TAB]);
    expect(reader.state.listings[3]).toMatchObject({ x: 4, y: 7 });
  });

  it("checks each minute after the user opened the tab, until a check finds a change", async () => {
    await checkNow();
    reader.tabOpened();
    await vi.advanceTimersByTimeAsync(QUICK_MS - 1);
    expect(site.searches).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(site.searches).toHaveLength(2);

    site.listings.unshift(copyOf(SAVED[0], "new-in-tab", TAB));
    await vi.advanceTimersByTimeAsync(QUICK_MS);
    expect(site.searches).toHaveLength(3);
    expect(reader.state.nextCheckAt).toBeNull();
  });

  it("stops after 3 quick checks that find no change", async () => {
    await checkNow();
    reader.tabOpened();
    await vi.advanceTimersByTimeAsync(3 * QUICK_MS);

    expect(site.searches).toHaveLength(4);
    expect(reader.state.nextCheckAt).toBeNull();
  });

  it("checks once when it is asked for one check", async () => {
    await checkNow();
    await vi.advanceTimersByTimeAsync(QUICK_MS);
    reader.tabOpened(1);
    await vi.advanceTimersByTimeAsync(5 * QUICK_MS);

    expect(site.searches).toHaveLength(2);
  });

  it("checks at once for the hotkey, but never twice in a minute", async () => {
    await checkNow();
    await vi.advanceTimersByTimeAsync(2 * QUICK_MS);
    reader.tabOpened();
    await vi.advanceTimersByTimeAsync(0);
    expect(site.searches).toHaveLength(2);

    for (let press = 0; press < 5; press++) reader.tabOpened();
    await vi.advanceTimersByTimeAsync(QUICK_MS - 1);
    expect(site.searches).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(site.searches).toHaveLength(3);
  });

  it("sends no quick check while off, over the budget or after an error", async () => {
    site.searchesIn6Hours = 400;
    await checkNow();
    reader.tabOpened();
    await vi.advanceTimersByTimeAsync(QUICK_MS);
    expect(site.searches).toHaveLength(1);

    app.settings.searchBudget = 600;
    site.failure = { status: 500, body: "" };
    await checkNow();
    expect(reader.state.status).toBe("error");
    reader.tabOpened();
    await vi.advanceTimersByTimeAsync(QUICK_MS);
    expect(site.searches).toHaveLength(2);

    app.settings.enabled = false;
    reader.refresh();
    reader.tabOpened();
    await nextHideout();
    expect(site.searches).toHaveLength(2);
  });

  it.each([
    [502, 60_000],
    [400, 10 * 60_000],
  ])(
    "checks for the hotkey after an error with status %i only %i milliseconds later",
    async (status, wait) => {
      site.failure = { status, body: "{}" };
      await checkNow();
      expect(reader.state.status).toBe("error");
      site.failure = null;

      await vi.advanceTimersByTimeAsync(wait - 1);
      reader.tabOpened();
      await vi.advanceTimersByTimeAsync(0);
      expect(site.searches).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      reader.tabOpened();
      await vi.advanceTimersByTimeAsync(0);
      expect(site.searches).toHaveLength(2);
      expect(reader.state.status).toBe("waiting");
    },
  );

  it("waits for the interval again after a check that worked", async () => {
    site.failure = { status: 502, body: "{}" };
    await checkNow();
    site.failure = null;
    await nextHideout(60_000);
    expect(site.searches).toHaveLength(2);
    await nextHideout(60_000);
    expect(site.searches).toHaveLength(2);

    // The next error is the first one again
    site.failure = { status: 502, body: "{}" };
    await checkNow();
    await nextHideout(60_000);
    expect(site.searches).toHaveLength(4);
  });

  it("checks at most every 5 minutes, whatever the interval says", async () => {
    app.settings.intervalMinutes = 1;
    await checkNow();

    await nextHideout(5 * 60_000 - 1);
    expect(site.searches).toHaveLength(1);
    await nextHideout(1);
    expect(site.searches).toHaveLength(2);
  });

  it("drops a listing that left the search result, and fetches it again when it comes back", async () => {
    await checkNow();
    const index = site.listings.findIndex((saved) => saved.id === IN_TAB[1]);
    const [sold] = site.listings.splice(index, 1);

    await nextHideout();
    expect(ids(reader.state.listings)).toEqual([IN_TAB[0], IN_TAB[2]]);

    site.listings.unshift(sold);
    site.fetches = [];
    await nextHideout();
    expect(site.fetches.flat()[0]).toBe(sold.id);
    expect(ids(reader.state.listings)).toEqual([sold.id, IN_TAB[0], IN_TAB[2]]);
  });

  it("follows an item moved into the tab, or to another place in it, when the search order stays the same", async () => {
    await checkNow();
    const arrived = site.listings[5];
    arrived.listing.stash = { name: TAB, x: 6, y: 0 };
    const moved = site.listings.find((saved) => saved.id === IN_TAB[0]);
    if (moved) moved.listing.stash = { name: TAB, x: 3, y: 3 };
    site.fetches = [];

    await nextHideout();

    expect(site.fetches.flat()).toHaveLength(SAVED.length);
    expect(ids(reader.state.listings)).toEqual(
      site.listings
        .filter((saved) => saved.listing.stash.name === TAB)
        .map((saved) => saved.id),
    );
    expect(
      reader.state.listings.find((listing) => listing.id === arrived.id),
    ).toMatchObject({ x: 6, y: 0 });
    expect(
      reader.state.listings.find((listing) => listing.id === IN_TAB[0]),
    ).toMatchObject({ x: 3, y: 3 });
  });

  it("keeps a fetch result it cannot read out of the tab and logs it", async () => {
    const broken = site.listings.find((saved) => saved.id === IN_TAB[1]);
    if (broken) broken.listing.stash = { name: TAB, x: -1, y: 0 };

    await checkNow();

    expect(ids(reader.state.listings)).toEqual([IN_TAB[0], IN_TAB[2]]);
    expect(console.warn).toHaveBeenCalledWith(
      "[appraiser] The fetch response has no readable listing for:",
      IN_TAB[1],
    );
  });

  it("reads only the newest 50 listings when the account has over 100, and counts all of them", async () => {
    site.listings = Array.from({ length: 150 }, (_, idx) =>
      copyOf(SAVED[idx % SAVED.length], `listing-${idx}`, idx % 2 ? TAB : "x"),
    );

    // The account limit allows 6 fetches in 6 seconds, so the reader waits between them
    await checkNow(20_000);

    expect(reader.state).toMatchObject({ total: 150, read: 50, hasMore: true });
    expect(site.fetches).toHaveLength(5);
    expect(site.fetches.flat()).toEqual(
      site.listings.slice(0, 50).map((saved) => saved.id),
    );
    expect(reader.state.listings).toHaveLength(25);
    expect(reader.state.status).toBe("waiting");
  });

  it("sends no search while the 6 hour search count is at the budget, and checks again in the next hideout", async () => {
    site.searchesIn6Hours = 400;
    await checkNow();
    expect(site.searches).toHaveLength(1);

    await checkNow();
    expect(site.searches).toHaveLength(1);
    expect(reader.state.status).toBe("budget-reached");
    expect(reader.state.nextCheckAt).toBeNull();

    app.settings.searchBudget = 401;
    await nextHideout();
    expect(site.searches).toHaveLength(2);
  });

  it("sends no search with a budget of 0, before the site has sent its 6 hour window", async () => {
    app.settings.searchBudget = 0;

    await checkNow();

    expect(site.searches).toEqual([]);
    expect(reader.state.status).toBe("budget-reached");
  });

  it("waits while the price check is open, and checks 30 seconds after it closes", async () => {
    app.priceCheckShown = true;

    await checkNow();
    expect(site.searches).toEqual([]);
    expect(reader.state.status).toBe("price-check-open");
    expect(reader.state.nextCheckAt).toBe(Date.now() + RETRY);

    app.priceCheckShown = false;
    await vi.advanceTimersByTimeAsync(RETRY);
    expect(site.searches).toHaveLength(1);
    expect(reader.state.status).toBe("waiting");
  });

  it("holds its fetches while the price check is open and goes on without a new search", async () => {
    site.afterFetch = () => {
      app.priceCheckShown = true;
      site.afterFetch = null;
    };

    const done = reader.checkNow();
    await vi.advanceTimersByTimeAsync(RETRY - 1);
    expect(reader.state.status).toBe("price-check-open");
    expect(site.fetches).toHaveLength(1);

    app.priceCheckShown = false;
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(site.fetches).toHaveLength(3);
    expect(site.searches).toHaveLength(1);
    expect(ids(reader.state.listings)).toEqual(IN_TAB);
  });

  it("stays off when it is turned off while the price check holds its fetches", async () => {
    site.afterFetch = () => {
      app.priceCheckShown = true;
    };

    const done = reader.checkNow();
    await vi.advanceTimersByTimeAsync(RETRY - 1);
    reader.stop();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    await done;

    expect(reader.state.status).toBe("off");
    expect(reader.state.nextCheckAt).toBeNull();
    expect(site.fetches).toHaveLength(1);
  });

  it("ends a check that the price check holds for longer than the interval, and searches again after it closes", async () => {
    site.afterFetch = () => {
      app.priceCheckShown = true;
    };

    await checkNow(INTERVAL);
    expect(reader.state.status).toBe("price-check-open");
    expect(site.fetches).toHaveLength(1);

    site.afterFetch = null;
    app.priceCheckShown = false;
    await vi.advanceTimersByTimeAsync(RETRY);
    expect(site.searches).toHaveLength(2);
    expect(site.fetches).toHaveLength(4);
    expect(ids(reader.state.listings)).toEqual(IN_TAB);
  });

  it("waits while a search waits in the limiters, as a price check search does", async () => {
    const [limiter] = common.RATE_LIMIT_RULES.SEARCH;
    void limiter.wait();
    const queued = limiter.wait();

    await checkNow();
    expect(site.searches).toEqual([]);
    expect(reader.state.status).toBe("busy");

    await vi.advanceTimersByTimeAsync(RETRY);
    await queued;
    expect(site.searches).toHaveLength(1);
  });

  it("ends a check whose fetches the limiters restrict for longer than the interval", async () => {
    await checkNow();
    site.listings.unshift(
      ...Array.from({ length: 11 }, (_, idx) =>
        copyOf(SAVED[0], `new-${idx}`, TAB),
      ),
    );
    site.fetches = [];
    // The limiters that the first check's responses set stay, so their restriction stays too
    site.afterFetch = () => {
      site.afterFetch = null;
      for (const limiter of common.RATE_LIMIT_RULES.FETCH)
        limiter.restrict(3600);
    };

    await checkNow();

    expect(site.fetches).toHaveLength(1);
    expect(reader.state.status).toBe("rate-limited");
    expect(reader.state.nextCheckAt).toBe(Date.now() + RETRY);
  });

  it("ends the check with the trade site's error, and sends no search while the limiters are restricted", async () => {
    site.failure = {
      status: 429,
      body: JSON.stringify({
        error: { code: 3, message: "Rate limit exceeded" },
      }),
      headers: { "retry-after": "60" },
    };

    await checkNow();
    expect(reader.state).toMatchObject({
      status: "error",
      error: "Rate limit exceeded",
      lastCheckAt: Date.now(),
      nextCheckAt: null,
    });
    expect(mainLog).toEqual([
      "warn [appraiser] The stash tab check failed: Rate limit exceeded",
    ]);

    site.failure = null;
    await checkNow();
    expect(site.searches).toHaveLength(1);
    expect(reader.state.status).toBe("rate-limited");
  });

  it("names the status when the trade site's error has no text", async () => {
    site.failure = { status: 400, body: '{"error":{"code":2}}' };

    await checkNow();

    expect(reader.state).toMatchObject({
      status: "error",
      error: "The trade site request failed (status 400).",
    });
    expect(mainLog).toEqual([
      "warn [appraiser] The stash tab check failed: The trade site request failed (status 400).",
    ]);
  });

  it("sends a repeated error to main's log once, and again after a check that worked", async () => {
    site.failure = { status: 503, body: "<html></html>" };

    await checkNow();
    await nextHideout();
    expect(site.searches).toHaveLength(2);
    expect(mainLog).toHaveLength(1);

    site.failure = null;
    await nextHideout();
    expect(reader.state.status).toBe("waiting");
    site.failure = { status: 503, body: "<html></html>" };
    site.listings.unshift(copyOf(SAVED[0], "new", TAB));
    await nextHideout();
    expect(mainLog).toHaveLength(2);
    expect(reader.state.error).toMatch(/status 503/);
  });

  describe("when the trade site answers only with a sign-in", () => {
    /** Runs what the connection of a browser starts. */
    async function connect() {
      link.value = CONNECTED;
      reader.browserConnected();
      await vi.advanceTimersByTimeAsync(20_000);
    }

    beforeEach(() => {
      site.signedIn = ["browser-appraiser"];
      site.refusal = TOO_COMPLEX;
    });

    it("reads the tab through the browser that is connected at the first check", async () => {
      link.value = CONNECTED;
      await checkNow(20_000);

      expect(reader.state).toMatchObject({ status: "waiting", error: null });
      expect(ids(reader.state.listings)).toEqual(IN_TAB);
      expect(site.senders.slice(0, 2)).toEqual([
        "appraiser",
        "browser-appraiser",
      ]);
    });

    it.each([
      ["a query that is too complex", TOO_COMPLEX],
      ["an unauthorized request", { status: 401, body: '{"error":{}}' }],
    ])(
      "checks again at once when a browser connects after %s",
      async (_, refusal) => {
        site.refusal = refusal;
        await checkNow();
        expect(reader.state.status).toBe("error");

        await connect();
        expect(reader.state).toMatchObject({ status: "waiting", error: null });
        expect(ids(reader.state.listings)).toEqual(IN_TAB);
      },
    );

    it("checks no second time for a browser that is not signed in either", async () => {
      site.signedIn = [];
      await checkNow();
      await connect();
      expect(reader.state.status).toBe("error");
      expect(site.senders.at(-1)).toBe("browser-appraiser");
      const { length } = site.senders;

      link.value = NO_LINK;
      await connect();
      expect(site.senders).toHaveLength(length);
    });

    it("sends nothing for a browser that connects after a check that worked, or that failed for another reason", async () => {
      site.signedIn = null;
      await checkNow();
      const { length } = site.senders;
      await connect();
      expect(site.senders).toHaveLength(length);

      link.value = NO_LINK;
      site.failure = { status: 503, body: "<html></html>" };
      await checkNow();
      await connect();
      expect(site.senders).toHaveLength(length + 1);
    });

    it("sends nothing for a browser that connects after it was turned off", async () => {
      await checkNow();
      app.settings.enabled = false;
      reader.refresh();
      const { length } = site.senders;

      await connect();
      expect(site.senders).toHaveLength(length);
      expect(reader.state).toMatchObject({ status: "off", nextCheckAt: null });
    });
  });

  it.each([
    [403, 1],
    [429, 0],
    [503, 0],
  ])(
    "counts a search refused with status %i as %i block of these searches",
    async (status, blocks) => {
      const { queueBlocks } = await import("@/web/appraiser/queue-block");
      site.failure = { status, body: "<html></html>" };
      await checkNow();

      expect(reader.state.status).toBe("error");
      expect(queueBlocks.value).toBe(blocks);
    },
  );

  it("counts no block for a search that main did not forward", async () => {
    const { queueBlocks } = await import("@/web/appraiser/queue-block");
    site.failure = {
      status: 403,
      body: "",
      headers: { "x-kalandra-not-sent": "refused" },
    };
    await checkNow();

    expect(reader.state.error).toBe(
      "The trade site request failed (status 403).",
    );
    expect(queueBlocks.value).toBe(0);
  });

  it("ends the check with a fetch error and keeps the listings it read", async () => {
    site.afterFetch = () => {
      if (site.fetches.length === 2) {
        site.failure = { status: 503, body: "<html></html>" };
      }
    };

    await checkNow();

    expect(reader.state.status).toBe("error");
    expect(site.fetches).toHaveLength(2);
    expect(ids(reader.state.listings)).toEqual([IN_TAB[0]]);
  });

  it.each([
    ["no-account", () => (app.accountName = " ")],
    ["no-league", () => (app.leagueId = undefined)],
  ])(
    "sends nothing and shows %s without its setting",
    async (status, unset) => {
      unset();

      await checkNow();

      expect(site.searches).toEqual([]);
      expect(reader.state.status).toBe(status);
      expect(reader.state.nextCheckAt).toBe(Date.now() + RETRY);
    },
  );

  it("stops, forgets the listings and sends nothing more when turned off", async () => {
    await checkNow();
    app.settings.enabled = false;

    reader.refresh();
    await vi.advanceTimersByTimeAsync(2 * INTERVAL);
    await reader.checkNow();

    expect(site.searches).toHaveLength(1);
    expect(reader.state).toMatchObject({
      status: "off",
      listings: [],
      total: null,
      lastCheckAt: null,
      nextCheckAt: null,
    });
  });

  it("checks at once when turned on, and sends nothing more for an unchanged tab", async () => {
    reader.refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(site.searches).toHaveLength(1);

    reader.refresh();
    await vi.advanceTimersByTimeAsync(3 * INTERVAL);
    expect(site.searches).toHaveLength(1);
    expect(reader.state.nextCheckAt).toBeNull();
  });

  it("reads the new tab at once after the tab name changes, even during a check", async () => {
    await checkNow();
    site.afterFetch = () => {
      site.afterFetch = null;
      app.settings.tabName = "1 Alchem";
      reader.refresh();
    };
    site.listings.unshift(copyOf(SAVED[0], "new", TAB));

    // A timer of 0 ms set while the fake clock runs timers waits 1 ms
    await nextHideout();
    await vi.advanceTimersByTimeAsync(1);

    expect(site.searches).toHaveLength(3);
    expect(ids(reader.state.listings)).toEqual(IN_ALCHEM);
    expect(reader.state.status).toBe("waiting");
  });

  it("forgets the listings of the old account at once when the account name changes", async () => {
    await checkNow();
    expect(reader.state.listings).toHaveLength(3);
    app.accountName = "";

    reader.refresh();
    expect(reader.state).toMatchObject({ listings: [], total: null, read: 0 });
    await vi.advanceTimersByTimeAsync(0);

    expect(reader.state.status).toBe("no-account");
    expect(site.searches).toHaveLength(1);
  });

  it("keeps one check when Check now or a refresh comes during it", async () => {
    site.afterFetch = () => {
      void reader.checkNow();
      reader.refresh();
    };

    await checkNow();

    expect(site.searches).toHaveLength(1);
    expect(site.fetches).toHaveLength(3);
  });

  it("changes nothing after a check that was stopped while it fetched", async () => {
    site.afterFetch = () => {
      reader.stop();
    };

    await checkNow();

    expect(site.fetches).toHaveLength(1);
    expect(reader.state).toMatchObject({ status: "off", listings: [] });
  });
});
