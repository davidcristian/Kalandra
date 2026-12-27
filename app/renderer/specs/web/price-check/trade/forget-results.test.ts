import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import type * as Trade from "@/web/price-check/trade/pathofexile-trade";

const json = (body: unknown) => new Response(JSON.stringify(body));

beforeEach(() => {
  vi.useFakeTimers();
  // The limiters and the kept answers are shared state of their modules
  vi.resetModules();
  setupTests();
});

afterEach(() => {
  vi.useRealTimers();
});

it("makes the next search and its fetches ask the site again, which otherwise keep their answers", async () => {
  const ids = Array.from({ length: 12 }, (_, i) => `id-${i}`);
  const asked: string[] = [];
  const { Host } = await import("@/web/background/IPC");
  vi.mocked(Host.proxy).mockImplementation(async (url) => {
    const isSearch = String(url).includes("/search/");
    if (isSearch || String(url).includes("/fetch/")) {
      asked.push(isSearch ? "search" : "fetch");
    }
    return isSearch
      ? json({ id: "query", result: ids, total: 12 })
      : json({ result: [] });
  });
  const trade: typeof Trade = await import(
    "@/web/price-check/trade/pathofexile-trade"
  );
  // Only the key of the kept answer reads this body
  const body = JSON.parse('{ "query": { "type": "any" } }');
  const search = async () => {
    // The limiters allow few requests before the site has sent its limits
    await vi.advanceTimersByTimeAsync(20_000);
    const searching = (async () => {
      const { id, result } = await trade.requestTradeResultList(
        body,
        "Standard",
      );
      for (const start of [0, 10]) {
        await trade.requestResults(id, result.slice(start, start + 10), {
          accountName: "",
        });
      }
    })();
    await vi.advanceTimersByTimeAsync(20_000);
    await searching;
  };
  await search();
  await search();
  expect(asked).toEqual(["search", "fetch", "fetch"]);

  trade.forgetTradeResults(body, "Standard");
  await search();
  expect(asked).toHaveLength(6);
});
