import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";
import type { IpcEvent, IpcEventPayload } from "@ipc/types";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import {
  gameWindow,
  recognize,
  shortRows,
} from "@specs/web/expedition-prices/captures";
import { fakeFrame, placed } from "@specs/web/stash-prices/fake-capture";
import {
  NORMAL_TAB,
  SyntheticFrame,
} from "@specs/web/stash-prices/synthetic-stash";
import type { Config } from "@/web/Config";
import type { TextImage } from "@/web/expedition-prices/reward-text-image";
import { screenReadingDefault } from "@/web/screen-reading/settings";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import { stashGrid } from "@/web/stash-prices/stash-grid";
import { connectControllers } from "./fake-controller";
import {
  stashPricesDefault,
  type StashPricesWidget,
} from "@/web/stash-prices/widget";

const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron/44.9.3";
const VIEW = { width: 1774, height: 998, dpr: 1 };

/** The game: what its window shows, and how often the page read it. */
const game = vi.hoisted(() => ({
  image: null as unknown,
  readings: 0,
  failure: null as Error | null,
}));
const mode = vi.hoisted(() => ({ onClick: false }));
vi.mock("@/web/expedition-prices/search-mode", () => ({
  get SEARCH_ON_CLICK() {
    return mode.onClick;
  },
}));

const trade = vi.hoisted(() => ({ searched: [] as string[] }));

vi.mock("@/web/screen-reading/game-frame", () => ({
  readGameWindow: async () => {
    game.readings += 1;
    if (game.failure) throw game.failure;
    return fakeFrame(game.image as PixelImage);
  },
}));
vi.mock("@/web/expedition-prices/read-text", () => ({
  // Only the panel has rewards; other text in the game names no item
  readText: async (image: TextImage) => ({
    lines: recognize(image, game.image === PANEL ? LINES : []),
  }),
}));
vi.mock("@/web/background/Prices", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePoeninja: () => ({
    loadedAt: { value: 1 },
    xchgRate: { value: undefined },
    findPriceByQuery: () => null,
    queuePricesFetch: () => {},
  }),
}));
vi.mock("@/web/expedition-prices/use-gem-pricer", async () => {
  const { createGemPricer } = await import(
    "@/web/expedition-prices/gem-pricer"
  );
  return {
    useGemPricer: () =>
      createGemPricer({
        leagueId: () => "Standard",
        pause: () => null,
        search: async ({ name }) => {
          trade.searched.push(name);
          return await new Promise(() => {});
        },
        log: () => {},
      }),
  };
});

const reader = vi.hoisted(() => ({
  state: {
    listings: [] as unknown[],
    status: "waiting",
    total: 1,
    read: 1,
  },
  calls: [] as string[],
}));
vi.mock("@/web/stash-prices/use-stash-reader", () => ({
  useStashReader: () => ({
    state: reader.state,
    enterHideout: () => reader.calls.push("hideout"),
    tabOpened: (checks = 3) => reader.calls.push(`opened ${checks}`),
  }),
}));

const LINES = [
  "1x Warding Rune of Hollowing",
  "Skill Level 20: Frostflame Nova",
  "Skill: Repulsion",
  "1x Warding Rune of Obsession",
  "",
];

const NOTHING = gameWindow(998, null);
const PANEL = gameWindow(998, shortRows().image, 30, 120);
const STASH = new SyntheticFrame(VIEW.width, VIEW.height)
  .gameWorld()
  .stash(
    stashGrid(VIEW, NORMAL_TAB, { unit: "px", left: 0, top: 0, cell: 0 }),
    12,
    [{ x: 0, y: 0, w: 2, h: 3 }],
  );

let sent: IpcEvent[];
let events: EventTarget;

interface Setup {
  stash?: Partial<StashPricesWidget>;
  rewards?: boolean;
  config?: Partial<Config>;
  userAgent?: string;
}

/** Starts the handler with stash prices and Expedition prices on, unless the setup says otherwise. */
async function start({ stash, rewards = true, config, userAgent }: Setup = {}) {
  vi.stubGlobal("navigator", { userAgent: userAgent ?? WINDOWS });
  setupTests({
    readClientLog: true,
    widgets: [
      reactive(priceCheckWidgetMock({ expeditionPrices: rewards })),
      reactive({ ...stashPricesDefault(), wmId: 3, enabled: true, ...stash }),
    ],
    ...config,
  });
  const { Host } = await import("@/web/background/IPC");
  Object.defineProperty(Host, "isElectron", {
    value: true,
    configurable: true,
  });
  vi.mocked(Host.sendEvent).mockImplementation((event) => {
    sent.push(event);
  });
  vi.mocked(Host.onEvent).mockImplementation((name, cb) => {
    const listener = cb as (payload: unknown) => void;
    events.addEventListener(name, (e) => {
      listener((e as CustomEvent).detail);
    });
    return new AbortController();
  });
  (await import("@/web/background/TradeData")).connectTradeLists();
  await (await import("@/assets/data")).init("en");
  const { useScreenReader } = await import(
    "@/web/screen-reading/use-screen-reader"
  );
  const { useExpeditionPrices } = await import(
    "@/web/expedition-prices/use-expedition-prices"
  );
  const { useStashDetector } = await import(
    "@/web/stash-prices/use-stash-detector"
  );
  return {
    ...useScreenReader(),
    rows: useExpeditionPrices().rows,
    marks: useStashDetector().state,
  };
}

async function receive<N extends IpcEvent["name"]>(
  name: N,
  payload: IpcEventPayload<N>,
) {
  events.dispatchEvent(new CustomEvent(name, { detail: payload }));
  await vi.advanceTimersByTimeAsync(0);
}

async function press(image: PixelImage, target = "read-screen") {
  game.image = image;
  await receive("MAIN->CLIENT::widget-action", { target });
}

const areaLine = (area: string) =>
  `2026/12/22 03:12:33 99623750 2caa05ff [DEBUG Client 18016] Generating level 79 area "${area}" with seed 2001206358`;

async function enter(area: string) {
  const { useClientLog } = await import("@/web/client-log/client-log");
  useClientLog().handleLine(areaLine(area));
  await nextTick();
}

/** What the page told main that it shows, the last time. */
const lastShown = () => {
  const event = sent.findLast(
    ({ name }) => name === "OVERLAY->MAIN::reading-shown",
  );
  return event?.name === "OVERLAY->MAIN::reading-shown"
    ? event.payload
    : undefined;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  sent = [];
  events = new EventTarget();
  game.readings = 0;
  game.failure = null;
  trade.searched = [];
  mode.onClick = false;
  reader.calls = [];
  reader.state.listings = [placed({ x: 0, y: 0, w: 2, h: 3 })];
  vi.stubGlobal("window", {
    innerWidth: VIEW.width,
    innerHeight: VIEW.height,
    devicePixelRatio: 1,
    screenX: 100,
    screenY: 50,
    addEventListener: () => {},
  });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the hotkey that reads the game window", () => {
  it("reads the window once per press, and never without one", async () => {
    const { rows, marks } = await start();
    game.image = PANEL;
    await enter("ExpeditionLogBook_Reef");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(game.readings).toBe(0);

    await press(PANEL);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(game.readings).toBe(1);
    expect(rows.value).toHaveLength(5);
    expect(marks.open).toBe(false);

    await press(PANEL);
    expect(game.readings).toBe(2);
    expect(rows.value).toEqual([]);
  });

  it("shows the marks over the stash in a hideout, and hides them without another reading", async () => {
    const { marks } = await start();
    await enter("HideoutShrine");

    await press(STASH);
    expect(marks.open).toBe(true);
    expect(reader.calls).toEqual(["hideout", "opened 3"]);

    await press(STASH);
    expect(marks.open).toBe(false);
    expect(game.readings).toBe(1);
  });

  it.each([
    ["a panel", PANEL, 5, false],
    ["a stash", STASH, 0, true],
  ])(
    "finds %s when the area is not known",
    async (_, image, rowCount, marksOpen) => {
      const { rows, marks } = await start({ config: { readClientLog: false } });
      await press(image);

      expect(rows.value).toHaveLength(rowCount);
      expect(marks.open).toBe(marksOpen);
      expect(game.readings).toBe(1);
    },
  );

  it.each([
    ["HideoutShrine", "screen_reading.no_tab"],
    ["MapWharf", "screen_reading.no_panel"],
    [null, "screen_reading.nothing_found"],
  ])("says what it did not find in %s", async (area, text) => {
    const { note } = await start();
    if (area) await enter(area);
    await press(NOTHING);

    expect(note.value?.text).toBe(text);
  });

  it.each([
    ["another tab is open", [placed({ x: 5, y: 5, w: 2, h: 3 })], "other_tab"],
    ["no item was read yet", [], "no_items"],
  ])(
    "shows no marks when %s, and checks the trade site once",
    async (_, listings, text) => {
      reader.state.listings = listings;
      const { marks, note } = await start();
      await enter("HideoutShrine");
      await press(STASH);

      expect(marks.open).toBe(false);
      expect(note.value?.text).toBe(`screen_reading.${text}`);
      expect(reader.calls).toEqual(["hideout", "opened 1"]);
    },
  );

  it("hides the prices without a note when the panel is gone", async () => {
    const { rows, note } = await start();
    await enter("MapWharf");
    await press(PANEL);
    await press(NOTHING);

    expect(rows.value).toEqual([]);
    expect(note.value).toBeNull();
  });

  it("says why it cannot read, and reads at the next press", async () => {
    const { note, rows } = await start();
    await enter("MapWharf");
    game.failure = new Error("Permission denied");
    await press(PANEL);
    expect(note.value).toEqual({
      text: "screen_reading.failed",
      error: "Permission denied",
    });

    game.failure = null;
    await press(PANEL);
    expect(note.value).toBeNull();
    expect(rows.value).toHaveLength(5);
  });

  it.each<[string, Setup, string]>([
    [
      "both features are off",
      { stash: { enabled: false }, rewards: false },
      "MapWharf",
    ],
    ["only stash prices is on in a map", { rewards: false }, "MapWharf"],
    [
      "only Expedition prices is on in a town",
      { stash: { enabled: false } },
      "G_Endgame_Town",
    ],
    [
      "the language is not English in a map",
      { config: { language: "de" } },
      "MapWharf",
    ],
    [
      "the system is not Windows, in a map",
      { userAgent: "(X11; Linux) Electron" },
      "MapWharf",
    ],
  ])("reads nothing when %s", async (_, setup, area) => {
    await start(setup);
    await enter(area);
    await press(PANEL);

    expect(game.readings).toBe(0);
  });

  it.each<[string, Setup]>([
    ["with the setting off", { stash: { captureEnabled: false } }],
    ["outside Windows", { userAgent: "(X11; Linux) Electron" }],
  ])("shows the marks without a reading %s", async (_, setup) => {
    const { marks } = await start(setup);
    await enter("HideoutShrine");
    await press(NOTHING);

    expect(marks.open).toBe(true);
    expect(game.readings).toBe(0);
  });

  it("hides the prices when Expedition prices turns off", async () => {
    const { rows } = await start();
    await enter("MapWharf");
    await press(PANEL);

    const { AppConfig } = await import("@/web/Config");
    Object.assign(AppConfig().widgets[0], { expeditionPrices: false });
    await nextTick();
    expect(rows.value).toEqual([]);
  });
});

describe("what main knows of the reading", () => {
  it("gets no button while the key press itself starts the searches", async () => {
    await start();
    await enter("MapWharf");
    await press(PANEL);

    expect(trade.searched).toEqual(["Frostflame Nova"]);
    expect(lastShown()).toEqual({
      buttons: [],
      closeOnClick: true,
      closeOnWheel: "any",
    });
  });

  it("gets the buttons on the screen, and a click searches its gem", async () => {
    mode.onClick = true;
    const { rows } = await start();
    await enter("MapWharf");
    await press(PANEL);

    const shown = lastShown();
    expect(shown).toMatchObject({ closeOnClick: true, closeOnWheel: "any" });
    expect(shown?.buttons).toHaveLength(2);
    const [, nova] = rows.value;
    expect(shown?.buttons[0].y).toBeCloseTo(nova.top + 50);
    expect(shown?.buttons[0].x).toBeGreaterThan(100 + nova.left + nova.width);

    await receive("MAIN->OVERLAY::reading-button", { button: 1 });
    expect(trade.searched).toEqual(["Repulsion"]);
    expect(lastShown()?.buttons).toHaveLength(1);

    await receive("MAIN->OVERLAY::reading-button", { button: 7 });
    expect(trade.searched).toHaveLength(1);
  });

  it("closes the reading when main says so, and tells main that nothing shows", async () => {
    const { rows, marks } = await start();
    await enter("MapWharf");
    await press(PANEL);
    await receive("MAIN->OVERLAY::close-reading", { by: "mouse" });
    expect(rows.value).toEqual([]);
    expect(lastShown()).toBeNull();

    await enter("HideoutShrine");
    await press(STASH);
    expect(lastShown()).toEqual({
      buttons: [],
      closeOnClick: false,
      closeOnWheel: "ctrl",
    });
    await receive("MAIN->OVERLAY::close-reading", { by: "mouse" });
    expect(marks.open).toBe(false);
  });

  it("searches every gem with the other hotkey, which reads nothing", async () => {
    mode.onClick = true;
    await start();
    await enter("MapWharf");
    await press(PANEL);
    await press(PANEL, "search-rewards");

    expect(trade.searched).toEqual(["Frostflame Nova"]);
    expect(lastShown()?.buttons).toEqual([]);
    expect(game.readings).toBe(1);
  });
});

describe("the note at a Remnant", () => {
  const PRESS_REMNANT = "screen_reading.press_remnant";

  it("stays through key presses and the mouse until Escape", async () => {
    const { note, rows } = await start();
    await enter("ExpeditionLogBook_Reef");
    expect(lastShown()).toEqual({
      buttons: [],
      closeOnClick: false,
      closeOnWheel: "never",
    });
    await vi.advanceTimersByTimeAsync(600_000);
    await press(PANEL);
    await receive("MAIN->OVERLAY::close-reading", { by: "mouse" });
    expect(rows.value).toEqual([]);
    expect(note.value?.text).toBe(PRESS_REMNANT);

    await receive("MAIN->OVERLAY::close-reading", { by: "escape" });
    expect(note.value).toBeNull();
    expect(lastShown()).toBeNull();
  });

  it("comes back after a note that goes by itself", async () => {
    const { note } = await start();
    await enter("ExpeditionLogBook_Reef");
    await press(NOTHING);
    expect(note.value?.text).toBe("screen_reading.no_panel");

    await vi.advanceTimersByTimeAsync(10_000);
    expect(note.value?.text).toBe(PRESS_REMNANT);
  });

  it("goes when the player leaves the logbook or turns the prices off", async () => {
    const { note } = await start();
    await enter("ExpeditionLogBook_Reef");
    await enter("MapWharf");
    expect(note.value).toBeNull();

    await enter("ExpeditionLogBook_Tundra");
    const { AppConfig } = await import("@/web/Config");
    Object.assign(AppConfig().widgets[0], { expeditionPrices: false });
    await nextTick();
    expect(note.value).toBeNull();
  });
});

describe("the area from before the start", () => {
  it.each([
    ["HideoutShrine", "no_tab"],
    ["MapWharf", "no_panel"],
  ])("gives %s its own message", async (area, text) => {
    const { note } = await start();
    await receive("MAIN->CLIENT::last-area", { line: areaLine(area) });
    await press(NOTHING);

    expect(note.value?.text).toBe(`screen_reading.${text}`);
  });
});

describe("the controller buttons", () => {
  const withButtons = (setup: Setup = {}): Setup => ({
    ...setup,
    config: {
      screenReading: reactive({
        ...screenReadingDefault(),
        controllerButtons: [10, 11],
      }),
    },
  });
  const presses = () =>
    sent.filter(({ name }) => name === "OVERLAY->MAIN::controller-press")
      .length;

  it("tell main of each press, and read nothing before main sends it back", async () => {
    await start(withButtons());
    const hold = connectControllers(1);
    await vi.advanceTimersByTimeAsync(100);
    hold([10]);
    await vi.advanceTimersByTimeAsync(100);
    expect(presses()).toBe(0);

    hold([10, 11]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(presses()).toBe(1);
    expect(game.readings).toBe(0);

    hold([]);
    await vi.advanceTimersByTimeAsync(100);
    hold([10, 11]);
    await vi.advanceTimersByTimeAsync(100);
    expect(presses()).toBe(2);
  });

  it.each<[string, Setup]>([
    ["no buttons are set", {}],
    [
      "both features are off",
      withButtons({ rewards: false, stash: { enabled: false } }),
    ],
  ])("are not read when %s", async (_, setup) => {
    await start(setup);
    const hold = connectControllers(1);
    await vi.advanceTimersByTimeAsync(100);
    hold([10, 11]);
    await vi.advanceTimersByTimeAsync(100);

    expect(presses()).toBe(0);
  });

  it("follow the setting", async () => {
    await start(withButtons());
    const hold = connectControllers(1);
    const { AppConfig } = await import("@/web/Config");
    AppConfig().screenReading.controllerButtons = [3];
    await nextTick();
    await vi.advanceTimersByTimeAsync(100);
    hold([10, 11]);
    await vi.advanceTimersByTimeAsync(100);
    expect(presses()).toBe(0);

    hold([3]);
    await vi.advanceTimersByTimeAsync(100);
    expect(presses()).toBe(1);
  });
});

describe("entering an area", () => {
  it("closes what the last area showed", async () => {
    const { rows, marks } = await start();
    await enter("MapWharf");
    await press(PANEL);
    await enter("HideoutShrine");
    expect(rows.value).toEqual([]);

    await press(STASH);
    await enter("MapWharf");
    expect(marks.open).toBe(false);
  });

  const reading = (changes: Partial<Config["screenReading"]>): Setup => ({
    config: { screenReading: { ...screenReadingDefault(), ...changes } },
  });

  it.each<[string, Setup, string | undefined]>([
    ["HideoutShrine", {}, "press_stash"],
    ["ExpeditionLogBook_Reef", {}, "press_remnant"],
    ["MapWharf", {}, undefined],
    ["MapHideoutShrine_Claimable", {}, undefined],
    ["G_Endgame_Town", {}, undefined],
    ["HideoutShrine", { stash: { enabled: false } }, undefined],
    ["ExpeditionLogBook_Reef", { rewards: false }, undefined],
    ["HideoutShrine", reading({ hideStashNote: true }), undefined],
    ["HideoutShrine", reading({ hideRemnantNote: true }), "press_stash"],
    ["ExpeditionLogBook_Reef", reading({ hideRemnantNote: true }), undefined],
    [
      "ExpeditionLogBook_Reef",
      reading({ hideStashNote: true }),
      "press_remnant",
    ],
    ["HideoutShrine", reading({ key: null }), undefined],
    ["ExpeditionLogBook_Reef", reading({ key: null }), undefined],
    [
      "HideoutShrine",
      reading({ key: null, controllerButtons: [10] }),
      "press_stash",
    ],
    ["HideoutShrine", { config: { readClientLog: false } }, undefined],
  ])("shows a note in %s with %o: %s", async (area, setup, text) => {
    const { note } = await start(setup);
    await enter(area);

    expect(note.value?.text).toBe(text && `screen_reading.${text}`);
    expect(game.readings).toBe(0);
  });

  it("removes the note of the hideout after a few seconds", async () => {
    const { note } = await start();
    await enter("HideoutShrine");
    const { NOTE_MS } = await import("@/web/screen-reading/use-screen-reader");
    await vi.advanceTimersByTimeAsync(NOTE_MS - 1);
    expect(note.value).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1);

    expect(note.value).toBeNull();
  });
});
