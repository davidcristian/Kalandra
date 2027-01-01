import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestCreateOptions, createTestItem } from "@specs/helper";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/web/i18n";

/** The page's address, against which a browser resolves each address that it requests. */
const PAGE = "http://127.0.0.1:8584/";
const SITE = "www.pathofexile.com";

const ORDINARY = ["Standard", "HC Rise of the Abyssal", "My League (PL12345)"];
const SPECIAL = ["Team #1 (PL12345)", "Ready? (PL12345)", "100% (PL12345)"];

describe("the league in the paths of the trade site", () => {
  let requests: string[];

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    // The limiters and the kept answers are shared state of their modules
    vi.resetModules();
    setupTests();
    await init("en");
    requests = [];
    const { Host } = await import("@/web/background/IPC");
    vi.mocked(Host.proxy).mockImplementation(async (url) => {
      requests.push(`/proxy/${url}`);
      return new Response(JSON.stringify({ id: "abc", result: [], total: 0 }));
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function filtersFor(league: string) {
    const { createFilters } = await import(
      "@/web/price-check/filters/create-item-filters"
    );
    const item = createTestItem();
    const tagged = { ...item, info: { ...item.info, tradeTag: "test-tag" } };
    const filters = createFilters(tagged, {
      ...createTestCreateOptions(),
      exact: true,
    });
    filters.trade.league = league;
    return { item: tagged, filters };
  }

  /** Returns what sends each kind of search in a league. */
  async function sends(league: string): Promise<Array<() => Promise<unknown>>> {
    const { item, filters } = await filtersFor(league);
    const { createTradeRequest, requestTradeResultList } = await import(
      "@/web/price-check/trade/pathofexile-trade"
    );
    const { execBulkSearch } = await import(
      "@/web/price-check/trade/pathofexile-bulk"
    );
    const { sendSearch } = await import("@/web/appraiser/stash-requests");
    const body = createTradeRequest(filters, [], item);
    return [
      () => requestTradeResultList(body, league),
      () => execBulkSearch(item, filters, ["divine"], { accountName: "" }),
      () => sendSearch("Seller05#0005", league),
    ];
  }

  async function search(league: string) {
    const kinds = await sends(league);
    const searches = Promise.all(kinds.map((send) => send()));
    // The limiters allow few requests before the site has sent its limits
    await vi.advanceTimersByTimeAsync(60_000);
    await searches;
  }

  /** Returns the addresses of the pages that show a search on the site that the searches use and on the new one. */
  async function pages(league: string) {
    const { item, filters } = await filtersFor(league);
    const { builtInBrowserLink, defaultBrowserLink, searchPage } = await import(
      "@/web/price-check/trade/trade-page"
    );
    const page = searchPage(filters, [], item, "abc");
    const onOldSite = await builtInBrowserLink(page);
    setupTests({ newTradeSite: true });
    return [onOldSite, await defaultBrowserLink(page)];
  }

  it.each([...ORDINARY, ...SPECIAL])(
    "is one whole part of the path of each search: %s",
    async (league) => {
      await search(league);

      const paths = requests.map((request) => {
        const { pathname, search, hash } = new URL(request, PAGE);
        expect(search + hash).toBe("");
        return pathname.split("/").map(decodeURIComponent);
      });
      const api = ["", "proxy", SITE, "api", "trade2"];
      expect(paths.toSorted()).toEqual([
        [...api, "exchange", league],
        [...api, "search", league],
        [...api, "search", league],
      ]);
    },
  );

  it.each(["One/Two (PL12345)", "One\\Two (PL12345)"])(
    "that main does not forward fails each search at once, and the next one too: %s",
    async (league) => {
      const { Host } = await import("@/web/background/IPC");
      vi.mocked(Host.proxy).mockImplementation(async (url) => {
        const isRefused = /%2f|%5c/i.test(String(url));
        return new Response(null, {
          status: isRefused ? 403 : 200,
          headers: isRefused ? { "x-kalandra-not-sent": "refused" } : {},
        });
      });
      const failed = "The trade site request failed (status 403).";
      for (const send of [...(await sends(league)), ...(await sends(league))]) {
        await expect(send()).rejects.toThrow(failed);
      }
    },
  );

  it.each([...ORDINARY, ...SPECIAL])(
    "is one whole part of the address of each page: %s",
    async (league) => {
      const names = (await pages(league)).map((page) => {
        const { pathname, search, hash } = new URL(page);
        expect(search + hash).toBe("");
        return pathname.split("/").slice(-3).map(decodeURIComponent);
      });

      expect(names).toEqual([
        ["poe2", league, "abc"],
        ["poe2", league, "abc"],
      ]);
    },
  );

  it.each(ORDINARY)(
    "of an ordinary name is what a browser makes of the name as it is: %s",
    async (league) => {
      await search(league);
      const [page] = await pages(league);

      const encoded = league.replaceAll(" ", "%20");
      expect(requests).toContain(`/proxy/${SITE}/api/trade2/search/${encoded}`);
      expect(page).toBe(`https://${SITE}/trade2/search/poe2/${encoded}/abc`);
      expect(page).toBe(
        new URL(`https://${SITE}/trade2/search/poe2/${league}/abc`).href,
      );
    },
  );
});
