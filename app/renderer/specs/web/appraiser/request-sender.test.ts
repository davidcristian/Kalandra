import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NO_LINK } from "@ipc/browser-link";
import { setupTests } from "@specs/vitest.setup";
import { FakeTradeSite, SAVED } from "./fake-trade-site";

beforeEach(() => {
  vi.useFakeTimers();
  // The limiters and the kept answers are shared state of their modules
  vi.resetModules();
  setupTests();
});

afterEach(() => {
  vi.useRealTimers();
});

it("sends no request of the price check as the appraiser", async () => {
  const site = new FakeTradeSite();
  const { Host } = await import("@/web/background/IPC");
  vi.mocked(Host.proxy).mockImplementation(site.proxy);
  const trade = await import("@/web/price-check/trade/pathofexile-trade");

  // The fake site reads only the text of this body
  const body = JSON.parse('{ "query": {} }');
  await trade.requestTradeResultList(body, "Standard");
  await trade.requestResults("query", ["a"], { accountName: "" });

  expect(site.senders).toEqual(["main", "main"]);
});

it("reads a tab through the browser when the site answers only a sign-in", async () => {
  const site = new FakeTradeSite();
  site.signedIn = ["browser-appraiser"];
  const { Host } = await import("@/web/background/IPC");
  vi.mocked(Host.proxy).mockImplementation(site.proxy);
  Host.browserLink.value = { ...NO_LINK, isConnected: true };
  const { createStashReader } = await import("@/web/appraiser/stash-reader");
  const tabName = SAVED[0].listing.stash.name;
  const reader = createStashReader({
    settings: () => ({
      enabled: true,
      tabName,
      intervalMinutes: 10,
      searchPace: 40,
      searchBudget: 400,
      maxItems: 0,
    }),
    accountName: () => "Seller05#0005",
    leagueId: () => "Standard",
    priceCheckShown: () => false,
  });

  const check = reader.checkNow();
  await vi.advanceTimersByTimeAsync(120_000);
  await check;
  reader.stop();
  Host.browserLink.value = NO_LINK;

  // The app's own first request of each kind finds out that it needs a sign-in
  const [first, second, third, ...others] = site.senders;
  expect([first, second, third]).toEqual([
    "appraiser",
    "browser-appraiser",
    "appraiser",
  ]);
  expect(new Set(others)).toEqual(new Set(["browser-appraiser"]));
  expect(site.fetches.flat()).toContain(SAVED[0].id);
});
