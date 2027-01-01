import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, type ComponentPublicInstance } from "vue";
import { renderToString } from "vue/server-renderer";
import { setupTests } from "@specs/vitest.setup";
import { createTestCreateOptions, createTestItem } from "@specs/helper";
import type { Config } from "@/web/Config";
import { init } from "@/web/i18n";
import { createFilters } from "@/web/price-check/filters/create-item-filters";
import TradeLinks from "@/web/price-check/trade/TradeLinks.vue";
import {
  exchangePage,
  searchPage,
  type TradePage,
} from "@/web/price-check/trade/trade-page";

type TradeLinksInstance = InstanceType<typeof TradeLinks>;

/** Reads the search that an address of the trade site contains. */
function readQuery(link: string): unknown {
  const id = link.slice(link.lastIndexOf("/") + 1);
  expect(id).toMatch(/^[\w-]+$/);
  return JSON.parse(gunzipSync(Buffer.from(id, "base64url")).toString());
}

function testPages(league = "Standard") {
  const item = createTestItem();
  const tagged = { ...item, info: { ...item.info, tradeTag: "test-tag" } };
  const filters = createFilters(tagged, {
    ...createTestCreateOptions(),
    exact: true,
  });
  filters.trade.league = league;
  return {
    search: (id?: string) => searchPage(filters, [], tagged, id),
    exchange: () => exchangePage(filters, tagged, ["divine"]),
  };
}

describe("the Trade button", () => {
  let builtIn: string[];
  let defaultBrowser: string[];

  beforeEach(() => {
    builtIn = [];
    defaultBrowser = [];
    vi.stubGlobal("document", { documentElement: { lang: "" } });
    vi.stubGlobal("window", {
      open: (url: string) => {
        defaultBrowser.push(url);
      },
    });
    setupTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function open(
    page: TradePage,
    isExternal: boolean,
    config: Partial<Config> = {},
  ) {
    setupTests(config);
    let links: TradeLinksInstance | undefined;
    // Vitest's node environment compiles .vue files for server rendering, so only renderToString runs them
    const app = createSSRApp(TradeLinks, { getPage: () => page });
    app.use(await init("en"));
    app.provide("builtin-browser", (url: string) => {
      builtIn.push(url);
    });
    app.mixin({
      created(this: ComponentPublicInstance) {
        if ("getPage" in this) links = this as TradeLinksInstance;
      },
    });
    await renderToString(app);
    if (!links) throw new Error("The app rendered no TradeLinks");
    await links.open(isExternal);
  }

  it("opens a new search on the new site, with the search in the address", async () => {
    const page = testPages().search();

    await open(page, true, { newTradeSite: true });

    expect(builtIn).toEqual([]);
    expect(defaultBrowser).toHaveLength(1);
    expect(defaultBrowser[0]).toMatch(
      /^https:\/\/pathofexile2\.com\/trade\/search\/poe2\/Standard\/[\w-]+$/,
    );
    const query = readQuery(defaultBrowser[0]);
    expect(query).toEqual(JSON.parse(JSON.stringify(page.query)));
    expect(query).toHaveProperty("status.option");
  });

  it("opens a new search on the old site while the setting is off, with the search in the address", async () => {
    const page = testPages().search();

    await open(page, true);

    expect(builtIn).toEqual([]);
    expect(defaultBrowser).toHaveLength(1);
    expect(defaultBrowser[0]).toMatch(
      /^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Standard\/[\w-]+$/,
    );
    expect(readQuery(defaultBrowser[0])).toEqual(
      JSON.parse(JSON.stringify(page.query)),
    );
  });

  it.each<[string, string, Partial<Config>]>([
    ["the old site", "https://www.pathofexile.com/trade2", {}],
    ["the new site", "https://pathofexile2.com/trade", { newTradeSite: true }],
    [
      "the old site for another language that prefers the English one",
      "https://www.pathofexile.com/trade2",
      { language: "de", preferredTradeSite: "www" },
    ],
    [
      "the new site in a language that does not show the setting",
      "https://pathofexile2.com/de/trade",
      { language: "de" },
    ],
  ])(
    "opens a search that was already sent by its id on %s",
    async (_, site, config) => {
      await open(testPages().search("abc123"), true, config);

      expect(defaultBrowser).toEqual([`${site}/search/poe2/Standard/abc123`]);
    },
  );

  it.each([
    ["old", false, "https://www.pathofexile.com/trade2"],
    ["new", true, "https://pathofexile2.com/trade"],
  ])(
    "opens a currency exchange on the %s site",
    async (_, newTradeSite, site) => {
      await open(testPages().exchange(), true, { newTradeSite });

      expect(defaultBrowser[0]).toContain(`${site}/exchange/poe2/Standard/`);
      expect(readQuery(defaultBrowser[0])).toMatchObject({
        have: ["divine"],
        want: ["test-tag"],
      });
    },
  );

  it("encodes the name of a private league", async () => {
    await open(testPages("Us / Them (PL123)").search("abc"), true, {
      newTradeSite: true,
    });

    expect(defaultBrowser).toEqual([
      "https://pathofexile2.com/trade/search/poe2/Us%20%2F%20Them%20(PL123)/abc",
    ]);
  });

  it("opens the old address on the Taiwan realm", async () => {
    await open(testPages().search("abc"), true, {
      language: "cmn-Hant",
      realm: "pc-garena",
    });

    expect(defaultBrowser[0]).toContain("/trade2/search/poe2/Standard/abc");
  });

  it("opens the new site in the built-in browser too while the searches go there, for its sign-in", async () => {
    await open(testPages().search("abc123"), false, { newTradeSite: true });

    expect(builtIn).toEqual([
      "https://pathofexile2.com/trade/search/poe2/Standard/abc123",
    ]);
  });

  it("opens the old site in the built-in browser, whose sign-in the searches use", async () => {
    const page = testPages().search();

    await open(page, false);

    expect(defaultBrowser).toEqual([]);
    const [address, query] = builtIn[0].split("?q=");
    expect(address).toBe(
      "https://www.pathofexile.com/trade2/search/poe2/Standard",
    );
    expect(JSON.parse(query)).toEqual(
      JSON.parse(JSON.stringify(page.oldQuery)),
    );
  });
});
