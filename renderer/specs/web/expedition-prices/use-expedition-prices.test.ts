import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ComponentPublicInstance,
  createSSRApp,
  nextTick,
  reactive,
  type ShallowRef,
  shallowRef,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { drawScaled } from "@specs/web/stash-prices/fake-capture";
import {
  priceCheckWidgetMock,
  setupFetchMock,
  setupTests,
} from "@specs/vitest.setup";
import { AppConfig, type Config } from "@/web/Config";
import type { DbQuery } from "@/web/background/Prices";
import { FRAME_MS, IDLE_FRAMES } from "@/web/expedition-prices/reward-watcher";
import { createGemPricer, PACE_MS } from "@/web/expedition-prices/gem-pricer";
import type { TextImage } from "@/web/expedition-prices/reward-text-image";
import { LINGER_MS } from "@/web/stash-prices/shared-capture";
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
  budgetReached: false,
  answer: (() => {}) as (status: "priced" | "too-few" | "error") => void,
}));

// The pricer of the app without the trade site: each search waits for `trade.answer()`
function fakeGemPricer() {
  return createGemPricer({
    leagueId: () => "Standard",
    pause: () => (trade.budgetReached ? "budget-reached" : null),
    search: async ({ name, level }) => {
      trade.searched.push(`${name} ${level ?? "any"}`);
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

const GEM_LINES = [
  "Skill Level 20: Frostflame Nova",
  "Skill: Repulsion",
  "1x Warding Rune of Bodyguards",
  "1x Warding Rune of Obsession",
  "Support: Atalui's Bloodletting",
];

const page = {
  frame: gameWindow(998, null),
  tracks: [] as Array<{ readyState: string; stop: () => void }>,
  resized: () => {},
  lines: LINES,
};

function stubPage() {
  page.tracks = [];
  vi.stubGlobal("window", {
    innerWidth: 1774,
    innerHeight: 998,
    devicePixelRatio: 1,
    addEventListener: (_name: string, listener: () => void) => {
      page.resized = listener;
    },
  });
  vi.stubGlobal("navigator", {
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron/44.9.3",
    mediaDevices: {
      getDisplayMedia: async () => {
        const track = {
          readyState: "live",
          stop: () => (track.readyState = "ended"),
        };
        page.tracks.push(track);
        return { getVideoTracks: () => [track], getTracks: () => [track] };
      },
    },
  });
  vi.stubGlobal("document", {
    documentElement: { lang: "" },
    createElement: () => ({
      videoWidth: 1774,
      videoHeight: 998,
      play: async () => {},
    }),
  });
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      getContext() {
        let area = { width: 0, height: 0, scale: 1 };
        return {
          drawImage: (...args: [unknown, ...number[]]) => {
            area = {
              width: args[3],
              height: args[4],
              scale: args[7] / args[3],
            };
          },
          getImageData: () => drawScaled(page.frame, area),
        };
      }
    },
  );
}

const capturing = () =>
  page.tracks.some((track) => track.readyState === "live");

let focus: ShallowRef<{ game: boolean; overlay: boolean }>;

/** Starts the prices with the setting on and the game active, unless `changes` say otherwise. */
async function start(
  changes: Partial<Config> = {},
  expeditionPrices = true,
  isElectron = true,
) {
  setupTests({
    widgets: [reactive(priceCheckWidgetMock({ expeditionPrices }))],
    ...changes,
  });
  const { Host } = await import("@/web/background/IPC");
  Object.defineProperty(Host, "isElectron", {
    value: isElectron,
    configurable: true,
  });
  Host.focus = focus;
  const { connectTradeLists } = await import("@/web/background/TradeData");
  connectTradeLists();
  const { init } = await import("@/assets/data");
  await init("en");
  const { useExpeditionPrices } = await import(
    "@/web/expedition-prices/use-expedition-prices"
  );
  const expedition = useExpeditionPrices();
  await vi.advanceTimersByTimeAsync(0);
  return expedition;
}

async function show(frame: PixelImage) {
  page.frame = frame;
  await vi.advanceTimersByTimeAsync((IDLE_FRAMES + 1) * FRAME_MS);
}

const openPanel = () => gameWindow(998, shortRows().image, 30, 120);

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  stubPage();
  setupFetchMock();
  prices.loadedAt.value = 1;
  prices.queued = 0;
  page.lines = LINES;
  trade.searched = [];
  trade.budgetReached = false;
  gemPricer = fakeGemPricer();
  focus = shallowRef({ game: true, overlay: false });
});

afterEach(async () => {
  focus.value = { game: false, overlay: false };
  await nextTick();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("useExpeditionPrices", () => {
  it("prices each row of the open panel and marks the one worth most", async () => {
    const { rows } = await start();
    expect(rows.value).toEqual([]);

    await show(openPanel());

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

    await show(gameWindow(998, null));
    expect(rows.value).toEqual([]);
  });

  it("shows nothing when no row names an item, and every row when one does", async () => {
    page.lines = ["Waypoint", "", "x% ~~", "The Master's Servant", ""];
    const { rows } = await start();
    await show(openPanel());
    expect(rows.value).toEqual([]);

    await show(gameWindow(998, null));
    page.lines = ["Unique Belt", "", "", "1x Warding Rune of Obsession", ""];
    await show(openPanel());
    expect(rows.value.map(({ price }) => price)).toEqual(Array(5).fill(null));
  });

  it("prices the other rows at once while a trade search prices each gem without a price", async () => {
    page.lines = GEM_LINES;
    const { rows } = await start();
    await show(openPanel());
    const shown = () =>
      rows.value.map(({ price, search, best }) => [price, search, best]);

    expect(shown()).toEqual([
      [null, "searching", false],
      [null, "queued", false],
      ["2 div", null, true],
      [null, null, false],
      ["20 c", null, false],
    ]);

    trade.answer("priced");
    await vi.advanceTimersByTimeAsync(PACE_MS);
    expect(shown().slice(0, 3)).toEqual([
      ["3 div", null, true],
      [null, "searching", false],
      ["2 div", null, false],
    ]);
    trade.answer("too-few");
    await vi.advanceTimersByTimeAsync(PACE_MS);
    expect(shown()[1]).toEqual([null, "too-few", false]);
    expect(trade.searched).toEqual(["Frostflame Nova 20", "Repulsion any"]);
  });

  it("says when the search budget holds the gems, and shows no price after an error", async () => {
    page.lines = GEM_LINES;
    trade.budgetReached = true;
    const { rows } = await start();
    await show(openPanel());
    expect(rows.value[0]).toMatchObject({ search: "budget-reached" });

    trade.budgetReached = false;
    await vi.advanceTimersByTimeAsync(PACE_MS);
    trade.answer("error");
    await vi.advanceTimersByTimeAsync(0);
    expect(rows.value[0]).toMatchObject({ price: null, search: null });
  });

  it("searches no gem after the panel closed", async () => {
    page.lines = GEM_LINES;
    await start();
    await show(openPanel());
    await show(gameWindow(998, null));
    trade.answer("priced");
    await vi.advanceTimersByTimeAsync(5 * PACE_MS);

    expect(trade.searched).toHaveLength(1);
  });

  it("shows nothing before the price file is loaded", async () => {
    prices.loadedAt.value = 0;
    const { rows } = await start();
    await show(openPanel());

    expect(rows.value).toEqual([]);
  });

  it("captures nothing while the setting is off, and starts when it turns on", async () => {
    await start({}, false);
    expect(page.tracks).toEqual([]);

    Object.assign(AppConfig().widgets[0], { expeditionPrices: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(capturing()).toBe(true);
  });

  it("captures nothing while the game is not active", async () => {
    focus.value = { game: false, overlay: true };
    await start();
    expect(capturing()).toBe(false);

    focus.value = { game: true, overlay: false };
    await vi.advanceTimersByTimeAsync(0);
    expect(capturing()).toBe(true);
  });

  it("captures nothing in a browser tab, outside Windows or in another language than English", async () => {
    await start({}, true, false);
    vi.resetModules();
    await start({ language: "de" });
    vi.resetModules();
    Object.assign(navigator, { userAgent: "(X11; Linux x86_64) Electron" });
    await start();

    expect(page.tracks).toEqual([]);
  });

  it.each([
    { readClientLog: true, inMap: true, inTown: false },
    { readClientLog: false, inMap: true, inTown: true },
  ])(
    "captures in a map, and in a town only without the log: $readClientLog",
    async ({ readClientLog, inMap, inTown }) => {
      await start({ readClientLog });
      const { useClientLog } = await import("@/web/client-log/client-log");
      const enter = async (area: string) => {
        useClientLog().handleLine(
          `2026/12/22 03:12:33 99623750 2caa05ff [DEBUG Client 18016] Generating level 79 area "${area}" with seed 2001206358`,
        );
        await vi.advanceTimersByTimeAsync(LINGER_MS);
      };

      await enter("MapWharf");
      expect(capturing()).toBe(inMap);
      await enter("G_Endgame_Town");
      expect(capturing()).toBe(inTown);
    },
  );
});

describe("ExpeditionPrices.vue", () => {
  it("draws the prices beside their rows, and says when a price is for one item or missing", async () => {
    const { rows } = await start();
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
  it("shows a spinner beside the gem that is searched, and which gems wait", async () => {
    page.lines = GEM_LINES;
    await start();
    await show(openPanel());
    const { init } = await import("@/web/i18n");
    const { default: layer } = await import(
      "@/web/expedition-prices/ExpeditionPrices.vue"
    );

    const html = await renderToString(
      createSSRApp(layer).use(await init("en")),
    );

    expect(html).toMatch(/fa-spinner[^>]*>(<[^>]*>)*searching/);
    expect(html.match(/fa-spinner/g)).toHaveLength(1);
    expect(html).toContain("waiting");
  });
});

describe("ExpeditionPricesOption.vue", () => {
  it.each([false, true])(
    "turns the setting from %s to the other value",
    async (on) => {
      setupTests({ widgets: [priceCheckWidgetMock({ expeditionPrices: on })] });
      const { init } = await import("@/web/i18n");
      const { default: option } = await import(
        "@/web/expedition-prices/ExpeditionPricesOption.vue"
      );
      const app = createSSRApp(option, { config: AppConfig() });
      let model: Option | undefined;
      app.use(await init("en")).mixin({
        created(this: ComponentPublicInstance) {
          if ("enabled" in this) model = this as Option;
        },
      });

      const html = await renderToString(app);

      expect(html).toContain("Price the rewards of Expedition stones");
      expect(model?.enabled).toBe(on);
      if (model) model.enabled = !on;
      expect(AppConfig().widgets[0]).toMatchObject({ expeditionPrices: !on });
    },
  );
});
