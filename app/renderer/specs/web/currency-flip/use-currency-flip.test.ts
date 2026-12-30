import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import {
  makeConfigReactive,
  setupFetchMock,
  setupTests,
} from "@specs/vitest.setup";
import type { DbQuery } from "@/web/background/Prices";
import type { Config } from "@/web/Config";
import { exchangeFrame, exchangeLines } from "./exchange";

const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron/44.9.3";
const LINUX = "Mozilla/5.0 (X11; Linux x86_64) Electron/44.9.3";
/** The price file: values in Divine Orbs, and none for that orb. */
const PRICES: Record<string, number> = {
  "Chaos Orb": 1 / 26.5,
  "Exalted Orb": 1 / 299,
  "Orb of Alchemy": 1 / 53,
};
const ALCHEMY = "Orb of Alchemy";

/** The game: the pair and the ratio that its window shows, and how often the page read it. */
const game = vi.hoisted(() => ({
  pair: ["", ""],
  ratio: "",
  readings: 0,
  failure: null as Error | null,
  wait: null as Promise<void> | null,
}));

vi.mock("@/web/screen-reading/game-frame", () => ({
  readGameWindow: async () => {
    game.readings += 1;
    await game.wait;
    if (game.failure) throw game.failure;
    return exchangeFrame();
  },
}));
vi.mock("@/web/expedition-prices/read-text", () => ({
  readText: async () => {
    const [want, have] = game.pair;
    return { lines: exchangeLines(want, have) };
  },
}));
vi.mock("@/web/currency-flip/ratio-digits", () => ({
  readRatioText: () => game.ratio || null,
}));
vi.mock("@/web/background/Prices", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePoeninja: () => ({
    loadedAt: { value: 1 },
    findPriceByQuery: ({ name }: DbQuery) =>
      name in PRICES ? { primaryValue: PRICES[name] } : null,
    queuePricesFetch: () => {},
  }),
}));

async function start({
  userAgent = WINDOWS,
  language = "en",
}: { userAgent?: string; language?: Config["language"] } = {}) {
  vi.stubGlobal("navigator", { userAgent });
  const { AppConfig } = await import("@/web/Config");
  const config = AppConfig();
  config.language = language;
  config.screenReading = { ...config.screenReading, flipKey: "F7" };
  const { Host } = await import("@/web/background/IPC");
  Object.defineProperty(Host, "isElectron", {
    value: true,
    configurable: true,
  });
  (await import("@/web/background/TradeData")).connectTradeLists();
  await (await import("@/assets/data")).init(language);
  const { useCurrencyFlip } = await import(
    "@/web/currency-flip/use-currency-flip"
  );
  const flip = useCurrencyFlip();
  return {
    ...flip,
    config,
    /** Presses the hotkey over the exchange with a pair. */
    async read(want: string, have: string, ratio: string) {
      game.pair = [want, have];
      game.ratio = ratio;
      await flip.press();
    },
  };
}

async function panelText(): Promise<string> {
  const { default: FlipPanel } = await import(
    "@/web/currency-flip/FlipPanel.vue"
  );
  const { init } = await import("@/web/i18n");
  const app = createSSRApp(FlipPanel).use(await init("en"));
  const html = await renderToString(app);
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  setupTests();
  makeConfigReactive();
  setupFetchMock();
  Object.assign(game, { readings: 0, failure: null, wait: null });
  vi.stubGlobal("window", {
    innerWidth: 2560,
    innerHeight: 1440,
    devicePixelRatio: 1,
    addEventListener: () => {},
  });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the hotkey that checks a currency flip", () => {
  it("gives the best flip after the purchase and the sale, with one reading each", async () => {
    const { read, flips, problem, isShown } = await start();
    expect(isShown.value).toBe(false);

    await read(ALCHEMY, "Chaos Orb", "2:1");
    expect(isShown.value).toBe(true);
    expect(problem.value).toBeNull();
    expect(flips.value).toEqual([]);

    await read("Divine Orb", ALCHEMY, "1:50");
    expect(flips.value).toHaveLength(1);
    expect(flips.value[0]).toMatchObject({
      start: "Chaos Orb",
      end: "Divine Orb",
    });
    expect(flips.value[0].margin).toBeCloseTo(0.06);
    expect(game.readings).toBe(2);
  });

  it("works in the language of the game", async () => {
    const { read, item, flips } = await start({ language: "de" });
    const { ITEM_BY_REF } = await import("@/assets/data");
    const german = (name: string) => ITEM_BY_REF("ITEM", name)?.[0].name ?? "";
    expect(german("Divine Orb")).not.toBe("Divine Orb");

    await read(german(ALCHEMY), german("Chaos Orb"), "2:1");
    expect(await panelText()).toContain(
      `I Want: ${german("Divine Orb")} / ${german("Exalted Orb")}. I Have: ${german(ALCHEMY)}.`,
    );
    await read(german("Divine Orb"), german(ALCHEMY), "1:50");
    expect(item.value).toBe(ALCHEMY);
    expect(flips.value[0].margin).toBeCloseTo(0.06);
  });

  it("reads an item with a colon in its name", async () => {
    const { read, item, problem } = await start();
    await read("Zarokh's Reliquary Key: Temporalis", "Divine Orb", "1:2");

    expect(problem.value).toBeNull();
    expect(item.value).toBe("Zarokh's Reliquary Key: Temporalis");
  });

  it("keeps the item when the rate between two currencies is read", async () => {
    const { read, item, flips } = await start();
    await read(ALCHEMY, "Chaos Orb", "2:1");
    await read("Divine Orb", ALCHEMY, "1:50");
    await read("Divine Orb", "Chaos Orb", "1:25");
    expect(item.value).toBe(ALCHEMY);
    expect(flips.value[0].baseSource).toBe("opposite");
    expect(flips.value[0].margin).toBeCloseTo(0);

    await read("Chaos Orb", "Divine Orb", "24:1");
    expect(flips.value[0].baseSource).toBe("read");
    expect(flips.value[0].margin).toBeCloseTo(-0.04);
  });

  it("marks a ratio far from the usual price", async () => {
    const { read, rates } = await start();
    for (const ratio of ["20:1", "1:5"]) {
      await read(ALCHEMY, "Chaos Orb", ratio);
      expect(rates.value[0].isFarOff).toBe(true);
    }
    await read(ALCHEMY, "Chaos Orb", "2:1");
    expect(rates.value).toHaveLength(1);
    expect(rates.value[0].isFarOff).toBe(false);

    // The sale comes after the purchase
    await read("Divine Orb", ALCHEMY, "1:530");
    expect(rates.value[1].isFarOff).toBe(true);
    await read("Divine Orb", ALCHEMY, "1:50");
    expect(rates.value[1].isFarOff).toBe(false);
    // The file has no price for it, so nothing says what is usual
    await read("Orb of Chance", "Chaos Orb", "1000:1");
    expect(rates.value[0].isFarOff).toBe(false);
  });

  it("drops the ratio of a pair whose new one it cannot read", async () => {
    const { read, rates, problem } = await start();
    await read(ALCHEMY, "Chaos Orb", "2:1");
    await read("Divine Orb", ALCHEMY, "1:50");
    await read(ALCHEMY, "Chaos Orb", "");
    expect(problem.value?.text).toBe("currency_flip.no_ratio");
    expect(rates.value.map(({ want }) => want)).toEqual(["Divine Orb"]);
  });

  it.each([
    [15 * 60_000 - 1, 1],
    [15 * 60_000, 0],
  ])("after %d ms, uses %d flips of an old ratio", async (age, count) => {
    const { read, flips } = await start();
    await read(ALCHEMY, "Chaos Orb", "2:1");
    await vi.advanceTimersByTimeAsync(age);
    await read("Divine Orb", ALCHEMY, "1:50");
    expect(flips.value).toHaveLength(count);
  });

  it("uses no ratio of another league, also one that was being read", async () => {
    const { read, rates, flips, isShown, config } = await start();
    config.leagueId = "Standard";
    await read(ALCHEMY, "Chaos Orb", "2:1");
    let give = () => {};
    game.wait = new Promise((resolve) => (give = resolve));
    const late = read("Divine Orb", ALCHEMY, "1:50");
    config.leagueId = "Hardcore";
    await nextTick();
    expect(isShown.value).toBe(false);
    give();
    await late;

    expect(rates.value).toEqual([]);
    expect(flips.value).toEqual([]);
    config.leagueId = "Standard";
    expect(flips.value).toHaveLength(1);
  });

  it.each([
    ["Doryani", "Chaos Orb", "1:2", "currency_flip.no_exchange"],
    [ALCHEMY, "Chaos Orb", "", "currency_flip.no_ratio"],
    [ALCHEMY, "Chaos Orb", "1:1.234", "currency_flip.no_ratio"],
    [ALCHEMY, "Orb of Chance", "1:2", "currency_flip.no_base"],
  ])(
    "says why %s for %s at '%s' gives nothing",
    async (want, have, ratio, text) => {
      const { read, problem, flips, place } = await start();
      await read(want, have, ratio);
      expect(place.value === null).toBe(text.endsWith("no_exchange"));
      expect(problem.value).toEqual({ text });
      expect(flips.value).toEqual([]);
    },
  );

  it("shows why a reading failed, and can read again", async () => {
    const { read, problem } = await start();
    game.failure = new Error("no picture");
    await read(ALCHEMY, "Chaos Orb", "2:1");
    expect(problem.value).toEqual({
      text: "screen_reading.failed",
      error: "no picture",
    });
    expect(await panelText()).toContain(
      "Could not read the screen: no picture",
    );
    game.failure = null;
    await read(ALCHEMY, "Chaos Orb", "2:1");
    expect(problem.value).toBeNull();
  });

  it("reads nothing outside Windows", async () => {
    const { read, problem } = await start({ userAgent: LINUX });
    await read(ALCHEMY, "Chaos Orb", "2:1");
    expect(problem.value).toEqual({ text: "currency_flip.windows_only" });
    expect(game.readings).toBe(0);
  });

  it("ignores a press while it reads", async () => {
    const { press, read, rates } = await start();
    const first = read(ALCHEMY, "Chaos Orb", "2:1");
    await press();
    await first;
    expect(game.readings).toBe(1);
    expect(rates.value).toHaveLength(1);
  });
});

describe("the panel of a currency flip", () => {
  it("goes at a press without the exchange, says why at the next one, and has its ratios again after", async () => {
    const { read, rates, problem, isShown } = await start();
    await read(ALCHEMY, "Chaos Orb", "2:1");
    await read("Doryani", "Stash", "");
    expect(isShown.value).toBe(false);

    await read("Doryani", "Stash", "");
    expect(isShown.value).toBe(true);
    expect(problem.value?.text).toBe("currency_flip.no_exchange");
    await read("Doryani", "Stash", "");
    expect(isShown.value).toBe(false);

    await read("Divine Orb", ALCHEMY, "1:50");
    expect(isShown.value).toBe(true);
    expect(rates.value).toHaveLength(2);
  });

  it("goes 90 seconds after the last press", async () => {
    const { read, isShown } = await start();
    await read(ALCHEMY, "Chaos Orb", "2:1");
    await vi.advanceTimersByTimeAsync(60_000);
    await read("Divine Orb", ALCHEMY, "1:50");
    await vi.advanceTimersByTimeAsync(89_999);
    expect(isShown.value).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(isShown.value).toBe(false);
  });

  it("goes when the user removes the hotkey or turns the price overlay off", async () => {
    const { read, isShown, config } = await start();
    await read(ALCHEMY, "Chaos Orb", "2:1");
    config.priceOverlay = false;
    await nextTick();
    expect(isShown.value).toBe(false);

    config.priceOverlay = true;
    await read(ALCHEMY, "Chaos Orb", "2:1");
    expect(isShown.value).toBe(true);
    config.screenReading = { ...config.screenReading, flipKey: null };
    await nextTick();
    expect(isShown.value).toBe(false);
  });

  it("shows each step of the best flip, and where the last rate is from", async () => {
    const { read } = await start();
    await read(ALCHEMY, "Chaos Orb", "2:1");
    await read("Divine Orb", ALCHEMY, "1:50");
    const text = await panelText();
    expect(text).toMatch(/Buy: 2 Orb of Alchemy : 1 chaos/);
    expect(text).toMatch(/Sell: 1 div : 50 Orb of Alchemy/);
    expect(text).toMatch(
      /\+6\.0% worth it Spend 50 chaos Buy about 100 Orb of Alchemy Sell for about 2 div Worth about 53 chaos 1 div = 26\.5 chaos \(hourly price\) Gain: \+3 chaos/,
    );
    expect(text).toContain("To close: Esc, or F7 with the exchange closed.");
    expect(text).not.toContain("Other routes:");

    await read("Divine Orb", "Chaos Orb", "1:25");
    expect(await panelText()).toMatch(
      /Rate: 1 div : 25 chaos .*0\.0% no flip .*1 div = 25 chaos \(from the opposite direction\) Gain: 0 chaos/,
    );
    await read("Chaos Orb", "Divine Orb", "24:1");
    expect(await panelText()).toMatch(
      /-4\.0% no flip .*1 div = 24 chaos Gain: -2 chaos/,
    );
  });

  it("names the trade to read next", async () => {
    const { read } = await start();
    await read(ALCHEMY, "Chaos Orb", "2:1");
    expect(await panelText()).toContain(
      "Now the sale. I Want: Divine Orb / Exalted Orb. I Have: Orb of Alchemy. Then press F7.",
    );
    await read("Chaos Orb", "Orb of Chance", "1:3");
    expect(await panelText()).toContain(
      "Now the purchase. I Want: Orb of Chance. I Have: Divine Orb / Exalted Orb. Then press F7.",
    );
  });

  it("lists the other routes under the best one", async () => {
    const { read } = await start();
    await read(ALCHEMY, "Exalted Orb", "1:5");
    await read("Chaos Orb", ALCHEMY, "1:2.2");
    await read("Divine Orb", ALCHEMY, "1:50");
    const text = await panelText();
    expect(text).toMatch(/\+19\.6% worth it .*Sell for about \S+ div/);
    expect(text).toContain(
      "Other routes: Buy with ex, sell for chaos: +2.6% marginal",
    );
  });

  it("says that the item has no ratio after one that it could not read", async () => {
    const { read } = await start();
    await read(ALCHEMY, "Chaos Orb", "");
    await read("Divine Orb", "Chaos Orb", "1:25");
    const text = await panelText();
    expect(text).toContain("No ratio of this item was read yet.");
    expect(text).toContain("Rate: 1 div : 25 chaos");
    expect(text).not.toContain("Now the");
  });
});
