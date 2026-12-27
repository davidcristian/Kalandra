import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { FakeTradeSite } from "@specs/web/stash-prices/fake-trade-site";

beforeEach(() => {
  vi.useFakeTimers();
  // The limiters and the kept answers are shared state of their modules
  vi.resetModules();
  setupTests();
});

afterEach(() => {
  vi.useRealTimers();
});

it("sends no request of the price check as the queue", async () => {
  const site = new FakeTradeSite();
  const { Host } = await import("@/web/background/IPC");
  vi.mocked(Host.proxy).mockImplementation(site.proxy);
  const trade = await import("@/web/price-check/trade/pathofexile-trade");

  // The fake site reads only the text of this body
  const body = JSON.parse('{ "query": {} }');
  await trade.requestTradeResultList(body, "Standard");
  await trade.requestResults("query", ["a"], { accountName: "" });

  expect(site.senders).toEqual([undefined, undefined]);
});
