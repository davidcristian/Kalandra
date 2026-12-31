import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ComponentPublicInstance, createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { fakeFrame } from "@specs/web/stash-prices/fake-capture";
import {
  makeConfigReactive,
  priceCheckWidgetMock,
  setupFetchMock,
  setupTests,
} from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import type { DbQuery } from "@/web/background/Prices";
import { createGemPricer } from "@/web/expedition-prices/gem-pricer";
import { PACE_MS } from "@/web/stash-prices/search-queue";
import type { TextImage } from "@/web/expedition-prices/reward-text-image";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import { gameWindow, recognize, shortRows } from "./captures";

type Option = ComponentPublicInstance & { enabled: boolean };

const PRICES: Record<string, number> = {
  "Warding Rune of Hollowing": 0.5,
  "Warding Rune of Bodyguards": 2,
  "Warding Rune of Equinox": 0.002,
  "Atalui's Bloodletting": 0.8,
  "Chaos Orb": 0.04,
  "Exalted Orb": 0.004,
  "Zarokh's Reliquary Key: Blessed Bonds": 3,
};
const LINES = [
  "1x Warding Rune of Hollowing",
  "DIX Warding Rune of Bodyguards",
  "3x Warding Rune of Equinox",
  "1x Warding Rune of Obsession",
  "",
];

const prices = vi.hoisted(() => ({ loadedAt: { value: 1 }, queued: 0 }));

vi.mock("@/web/background/Prices", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePoeninja: () => ({
    loadedAt: prices.loadedAt,
    findPriceByQuery: ({ name }: DbQuery) =>
      name in PRICES ? { primaryValue: PRICES[name] } : null,
    queuePricesFetch: () => prices.queued++,
  }),
}));

vi.mock("@/web/expedition-prices/read-text", () => ({
  readText: async (image: TextImage) => ({
    lines: recognize(image, page.lines),
  }),
}));

const trade = vi.hoisted(() => ({
  searched: [] as string[],
  askedBy: [] as Array<string | undefined>,
  isOverBudget: false,
  answer: (() => {}) as (status: "priced" | "too-few" | "error") => void,
}));

// The pricer of the app without the trade site: each search waits for `trade.answer()`
function fakeGemPricer() {
  return createGemPricer({
    leagueId: () => "Standard",
    pause: () => (trade.isOverBudget ? "budget-reached" : null),
    search: async ({ name, level, exactLevel, askedBy }) => {
      const exact = exactLevel ? " exact" : "";
      trade.askedBy.push(askedBy);
      trade.searched.push(`${name} ${level ?? "any"}${exact}`);
      return await new Promise((resolve, reject) => {
        trade.answer = (status) => {
          if (status === "error") reject(new Error("no answer"));
          else if (status === "too-few") resolve({ status });
          else {
            resolve({
              status,
              value: 3,
              low: 3,
              high: 3,
              reliability: "low",
              source: "listings",
            });
          }
        };
      });
    },
    log: () => {},
  });
}

let gemPricer: ReturnType<typeof fakeGemPricer>;
vi.mock("@/web/expedition-prices/use-gem-pricer", () => ({
  useGemPricer: () => gemPricer,
}));

const appraiser = vi.hoisted(() => ({ isRunning: false }));
vi.mock("@/web/appraiser/gems", () => ({
  areGemsRunning: () => appraiser.isRunning,
}));

const GEM_LINES = [
  "Skill Level 20: Frostflame Nova",
  "Skill: Repulsion",
  "1x Warding Rune of Bodyguards",
  "1x Warding Rune of Obsession",
  "Support: Atalui's Bloodletting",
];

const page = { lines: LINES };

/** Returns the app's prices, in a window of the captures' size. */
async function start() {
  setupTests({
    widgets: [priceCheckWidgetMock({ expeditionPrices: true })],
  });
  makeConfigReactive();
  const { connectTradeLists } = await import("@/web/background/TradeData");
  connectTradeLists();
  const { init } = await import("@/assets/data");
  await init("en");
  const { useExpeditionPrices } = await import(
    "@/web/expedition-prices/use-expedition-prices"
  );
  const prices = useExpeditionPrices();
  return {
    ...prices,
    /** Clicks a row. */
    searchRow: (row: number) => {
      prices.searchRow(row, "click");
    },
    askForRow: prices.searchRow,
    /** Reads one picture of the game. */
    show: async (image: PixelImage) => {
      const isPanel = await prices.read(fakeFrame(image));
      await vi.advanceTimersByTimeAsync(0);
      return isPanel;
    },
  };
}

const NO_PANEL = gameWindow(998, null);
const openPanel = (top = 120) => gameWindow(998, shortRows().image, 30, top);

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.stubGlobal("window", {
    innerWidth: 1774,
    innerHeight: 998,
    devicePixelRatio: 1,
    addEventListener: () => {},
  });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  setupFetchMock();
  prices.loadedAt.value = 1;
  prices.queued = 0;
  page.lines = LINES;
  trade.searched = [];
  trade.askedBy = [];
  trade.isOverBudget = false;
  appraiser.isRunning = false;
  gemPricer = fakeGemPricer();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("useExpeditionPrices", () => {
  it("says when the search budget holds a gem", async () => {
    page.lines = GEM_LINES;
    trade.isOverBudget = true;
    const { rows, show, searchRow } = await start();
    await show(openPanel());
    searchRow(0);
    expect(rows.value[0].search).toBe("budget-reached");

    trade.isOverBudget = false;
    await vi.advanceTimersByTimeAsync(PACE_MS);
    expect(rows.value[0].search).toBe("searching");
  });

  it("prices each row of the panel and marks the one worth most", async () => {
    const { rows, show } = await start();
    expect(rows.value).toEqual([]);

    expect(await show(openPanel())).toBe(true);

    expect(
      rows.value.map(({ price, each, best }) => [price, each, best]),
    ).toEqual([
      ["13 c", false, false],
      ["2 div", true, true],
      ["1\u200A.\u200A5 ex", false, false],
      [null, false, false],
      [null, false, false],
    ]);
    expect(prices.queued).toBe(1);
  });

  it("hides the prices when a reading finds no panel, or the list they already show", async () => {
    const { rows, show } = await start();
    await show(openPanel());
    expect(await show(NO_PANEL)).toBe(false);
    expect(rows.value).toEqual([]);

    await show(openPanel());
    expect(await show(openPanel())).toBe(true);
    expect(rows.value).toEqual([]);
  });

  it("prices a list that moved, or that has other rewards, in one reading", async () => {
    const { rows, show } = await start();
    await show(openPanel());
    const { top } = rows.value[0];

    await show(openPanel(150));
    expect(rows.value[0].top).toBeCloseTo(top + 30, -1);

    page.lines = ["1x Warding Rune of Bodyguards", ...LINES.slice(1)];
    await show(openPanel(150));
    expect(rows.value[0].price).toBe("2 div");
  });

  it("shows nothing when no row names an item, and every row when one does", async () => {
    page.lines = ["Waypoint", "", "x% ~~", "The Master's Servant", ""];
    const { rows, show } = await start();
    expect(await show(openPanel())).toBe(false);
    expect(rows.value).toEqual([]);

    page.lines = ["Unique Belt", "", "", "1x Warding Rune of Obsession", ""];
    await show(openPanel());
    expect(rows.value.map(({ price }) => price)).toEqual(Array(5).fill(null));
  });

  it("searches no waiting gem of a list that the key press hid", async () => {
    page.lines = GEM_LINES;
    const { show, searchRow } = await start();
    await show(openPanel());
    for (const row of [0, 1]) searchRow(row);
    await show(openPanel());
    trade.answer("priced");
    await vi.advanceTimersByTimeAsync(5 * PACE_MS);

    expect(trade.searched).toHaveLength(1);
  });

  it("searches a gem only when it is asked for, and prices the other rows at once", async () => {
    page.lines = GEM_LINES;
    const { rows, show, searchRow } = await start();
    await show(openPanel());
    const shown = () =>
      rows.value.map(({ price, search, best }) => [price, search, best]);
    await vi.advanceTimersByTimeAsync(5 * PACE_MS);

    expect(trade.searched).toEqual([]);
    expect(shown()).toEqual([
      [null, "offer", false],
      [null, "offer", false],
      ["2 div", null, true],
      [null, null, false],
      ["20 c", null, false],
    ]);

    searchRow(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(shown().slice(0, 2)).toEqual([
      [null, "offer", false],
      [null, "searching", false],
    ]);
    trade.answer("priced");
    await vi.advanceTimersByTimeAsync(5 * PACE_MS);

    expect(shown().slice(0, 3)).toEqual([
      [null, "offer", false],
      ["3 div", null, true],
      ["2 div", null, false],
    ]);
    expect(trade.searched).toEqual(["Repulsion any"]);
  });

  it("drops the gems that wait when the setting for exact levels changes, and searches with the new one", async () => {
    page.lines = GEM_LINES;
    const { rows, show, searchRow } = await start();
    await show(openPanel());
    for (const row of [0, 1]) searchRow(row);
    await vi.advanceTimersByTimeAsync(0);
    AppConfig().exactGemLevels = true;
    await vi.advanceTimersByTimeAsync(0);
    trade.answer("priced");
    await vi.advanceTimersByTimeAsync(2 * PACE_MS);
    expect(trade.searched).toEqual(["Frostflame Nova 20"]);
    expect(rows.value.slice(0, 2).map(({ search }) => search)).toEqual([
      "offer",
      "offer",
    ]);

    searchRow(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(trade.searched.at(-1)).toBe("Frostflame Nova 20 exact");
  });

  it("searches no row that needs no search", async () => {
    page.lines = GEM_LINES;
    const { show, searchRow } = await start();
    await show(openPanel());
    for (const row of [2, 3, 4, 9]) searchRow(row);
    await vi.advanceTimersByTimeAsync(PACE_MS);

    expect(trade.searched).toEqual([]);
  });

  it("prices an item with a colon in its name, and offers no search for one without a price", async () => {
    page.lines = [
      "2x Zarokh's Reliquary Key: Blessed Bonds",
      "1x Zarokh's Reliquary Key: Temporalis",
      ...GEM_LINES.slice(2),
    ];
    const { rows, show, gemOf, searchRow } = await start();
    await show(openPanel());
    for (const row of [0, 1]) searchRow(row);
    await vi.advanceTimersByTimeAsync(PACE_MS);

    expect(
      rows.value.slice(0, 2).map(({ price, search }) => [price, search]),
    ).toEqual([
      ["6 div", null],
      [null, null],
    ]);
    expect([gemOf(0), gemOf(1)]).toEqual([null, null]);
    expect(trade.searched).toEqual([]);
  });

  it("searches every gem without a price from the top, and offers one again after an error", async () => {
    page.lines = GEM_LINES;
    const { rows, show, searchRow } = await start();
    await show(openPanel());
    for (const row of [0, 1]) searchRow(row);
    await vi.advanceTimersByTimeAsync(0);
    const searches = () => rows.value.slice(0, 2).map(({ search }) => search);
    expect(searches()).toEqual(["searching", "queued"]);

    trade.answer("too-few");
    await vi.advanceTimersByTimeAsync(PACE_MS);
    expect(searches()).toEqual(["too-few", "searching"]);
    trade.answer("error");
    await vi.advanceTimersByTimeAsync(0);

    expect(searches()).toEqual(["too-few", "failed"]);
    expect(trade.searched).toEqual(["Frostflame Nova 20", "Repulsion any"]);
  });

  it.each(["click", "appraiser"] as const)(
    "tells the pricer that the %s asked for a gem",
    async (askedBy) => {
      page.lines = GEM_LINES;
      const { show, askForRow } = await start();
      await show(openPanel());
      askForRow(0, askedBy);
      await vi.advanceTimersByTimeAsync(0);

      expect(trade.askedBy).toEqual([askedBy]);
    },
  );

  it("searches no waiting gem after the prices are hidden", async () => {
    page.lines = GEM_LINES;
    const { show, hide, searchRow } = await start();
    await show(openPanel());
    for (const row of [0, 1]) searchRow(row);
    hide();
    trade.answer("priced");
    await vi.advanceTimersByTimeAsync(5 * PACE_MS);

    expect(trade.searched).toHaveLength(1);
  });

  it("shows nothing before the price file is loaded", async () => {
    prices.loadedAt.value = 0;
    const { rows, show } = await start();
    await show(openPanel());

    expect(rows.value).toEqual([]);
  });
});

describe("ExpeditionPrices.vue", () => {
  it("draws the prices beside their rows, and says when a price is for one item or missing", async () => {
    const { rows, show } = await start();
    await show(openPanel());
    const { init } = await import("@/web/i18n");
    const { default: layer } = await import(
      "@/web/expedition-prices/ExpeditionPrices.vue"
    );

    const html = await renderToString(
      createSSRApp(layer).use(await init("en")),
    );

    expect(html).toContain("2 div each");
    expect(html.match(/no price/g)).toHaveLength(2);
    const left = Number(/left:([\d.]+)px/.exec(html)?.[1]);
    expect(left).toBeGreaterThan(rows.value[0].left + rows.value[0].width);
    expect(left).toBeLessThan(560);
  });
});

describe("a gem in ExpeditionPrices.vue", () => {
  it("shows a button, then a spinner beside the gem that is searched and which gems wait", async () => {
    page.lines = GEM_LINES;
    const { show, searchRow } = await start();
    await show(openPanel());
    const { init } = await import("@/web/i18n");
    const { default: layer } = await import(
      "@/web/expedition-prices/ExpeditionPrices.vue"
    );

    const render = async () =>
      await renderToString(createSSRApp(layer).use(await init("en")));

    expect((await render()).match(/<button/g)).toHaveLength(2);
    for (const row of [0, 1]) searchRow(row);
    await vi.advanceTimersByTimeAsync(0);
    const html = await render();

    expect(html).not.toContain("<button");
    expect(html).toMatch(/fa-spinner[^>]*>(<[^>]*>)*searching/);
    expect(html.match(/fa-spinner/g)).toHaveLength(1);
    expect(html).toContain("waiting");
  });

  it("waits without a button when the appraiser will search it, and has one after an error", async () => {
    page.lines = GEM_LINES;
    appraiser.isRunning = true;
    const { rows, show, searchRow } = await start();
    await show(openPanel());
    const { init } = await import("@/web/i18n");
    const { default: layer } = await import(
      "@/web/expedition-prices/ExpeditionPrices.vue"
    );
    const render = async () =>
      await renderToString(createSSRApp(layer).use(await init("en")));

    expect(rows.value.map(({ search }) => search)).toEqual([
      "upcoming",
      "upcoming",
      null,
      null,
      null,
    ]);
    const html = await render();
    expect(html).not.toContain("<button");
    expect(html.match(/waiting/g)).toHaveLength(2);
    expect(trade.searched).toEqual([]);

    searchRow(0);
    await vi.advanceTimersByTimeAsync(0);
    trade.answer("error");
    await vi.advanceTimersByTimeAsync(0);
    expect(rows.value[0].search).toBe("failed");
    expect((await render()).match(/<button/g)).toHaveLength(1);
  });

  it("counts down to the next search on the first gem that waits, and on no other", async () => {
    page.lines = [
      "Skill Level 20: Frostflame Nova",
      "Skill Level 19: Frostflame Nova",
      "Skill: Repulsion",
      ...GEM_LINES.slice(3),
    ];
    const { rows, show, searchRow } = await start();
    await show(openPanel());
    for (const row of [0, 1, 2]) searchRow(row);
    await vi.advanceTimersByTimeAsync(0);
    trade.answer("priced");
    await vi.advanceTimersByTimeAsync(1000);
    const { init } = await import("@/web/i18n");
    const { default: layer } = await import(
      "@/web/expedition-prices/ExpeditionPrices.vue"
    );

    const html = await renderToString(
      createSSRApp(layer).use(await init("en")),
    );

    expect(rows.value.map(({ searchAt }) => searchAt !== null)).toEqual([
      false,
      true,
      false,
      false,
      false,
    ]);
    expect(html).toContain("next in 2s");
    expect(html.match(/waiting/g)).toHaveLength(1);
  });
});

describe("settings-expedition-prices.vue", () => {
  it.each([true, false])(
    "has the exact gem levels, off at first, only while the prices are on: %s",
    async (on) => {
      setupTests({ widgets: [priceCheckWidgetMock({ expeditionPrices: on })] });
      const { init } = await import("@/web/i18n");
      const { default: page } = await import(
        "@/web/expedition-prices/settings-expedition-prices.vue"
      );
      const app = createSSRApp(page, { config: AppConfig() });
      let model: (Option & { exactGemLevels: boolean }) | undefined;
      app.use(await init("en")).mixin({
        created(this: ComponentPublicInstance) {
          if ("exactGemLevels" in this) model = this as typeof model;
        },
      });

      const html = await renderToString(app);

      expect(/Look up exact gem levels[^]*Early in a league/.test(html)).toBe(
        on,
      );
      expect(model?.exactGemLevels).toBe(false);
      if (model) model.exactGemLevels = true;
      expect(AppConfig().exactGemLevels).toBe(true);
    },
  );

  it.each([false, true])(
    "turns the setting from %s to the other value",
    async (on) => {
      setupTests({ widgets: [priceCheckWidgetMock({ expeditionPrices: on })] });
      const { init } = await import("@/web/i18n");
      const { default: option } = await import(
        "@/web/expedition-prices/settings-expedition-prices.vue"
      );
      const app = createSSRApp(option, { config: AppConfig() });
      let model: Option | undefined;
      app.use(await init("en")).mixin({
        created(this: ComponentPublicInstance) {
          if ("enabled" in this) model = this as Option;
        },
      });

      const html = await renderToString(app);

      expect(html).toContain("Enable Expedition prices");
      expect(model?.enabled).toBe(on);
      if (model) model.enabled = !on;
      expect(AppConfig().widgets[0]).toMatchObject({ expeditionPrices: !on });
    },
  );
});
