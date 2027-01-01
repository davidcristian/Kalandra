import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";
import type { IpcEvent, IpcEventPayload } from "@ipc/types";
import { priceCheckWidgetMock, setupTests } from "@specs/vitest.setup";
import {
  gameWindow,
  recognize,
  shortRows,
} from "@specs/web/expedition-prices/captures";
import { fakeFrame } from "@specs/web/stash-prices/fake-capture";
import {
  NORMAL_TAB,
  SyntheticFrame,
} from "@specs/web/stash-prices/synthetic-stash";
import type { Config } from "@/web/Config";
import type { TextImage } from "@/web/expedition-prices/reward-text-image";
import { screenReadingDefault } from "@/web/screen-reading/settings";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import { RareItem } from "@specs/Parser/items";
import { RITUAL_PLACES, ritualGrid } from "@/web/stash-prices/ritual-grid";
import { stashGrid } from "@/web/stash-prices/stash-grid";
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
  wait: null as Promise<void> | null,
}));
const trade = vi.hoisted(() => ({
  searched: [] as string[],
  askedBy: undefined as string | undefined,
}));

vi.mock("@/web/screen-reading/game-frame", () => ({
  readGameWindow: async () => {
    game.readings += 1;
    await game.wait;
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
        search: async ({ name, askedBy }) => {
          trade.searched.push(name);
          trade.askedBy = askedBy;
          return await new Promise(() => {});
        },
        log: () => {},
      }),
  };
});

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

const RITUAL = new SyntheticFrame(VIEW.width, VIEW.height)
  .gameWorld()
  .stash(ritualGrid(VIEW, RITUAL_PLACES[0]), 12, [{ x: 0, y: 0, w: 2, h: 3 }]);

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

async function press(image: PixelImage, byController = false) {
  game.image = image;
  await receive("MAIN->CLIENT::widget-action", {
    target: "read-screen",
    byController,
  });
}

const areaLine = (area: string) =>
  `2026/12/22 03:12:33 99623750 2caa05ff [DEBUG Client 18016] Generating level 79 area "${area}" with seed 2001206358`;

async function writeLog(line: string) {
  const { useClientLog } = await import("@/web/client-log/client-log");
  useClientLog().handleLine(line);
  await nextTick();
}

const enter = async (area: string) => {
  await writeLog(areaLine(area));
};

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
  game.wait = null;
  trade.searched = [];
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

    await press(STASH);
    expect(marks.open).toBe(false);
    expect(game.readings).toBe(1);
  });

  it("finds a stash where the log names a map, only while stash prices are on", async () => {
    const { marks, note } = await start();
    await enter("MapWharf");
    await press(STASH);
    expect(marks.open).toBe(true);
    expect(game.readings).toBe(1);

    await press(STASH);
    const { AppConfig } = await import("@/web/Config");
    Object.assign(AppConfig().widgets[1], { enabled: false });
    await press(STASH);
    expect(marks.open).toBe(false);
    expect(note.value?.text).toBe("screen_reading.no_panel");
  });

  it("finds the items of a Ritual in a map, with only the Ritual prices on", async () => {
    const { marks, note } = await start({
      rewards: false,
      stash: { enabled: false },
    });
    await enter("MapWharf");
    await press(RITUAL);
    expect(game.readings).toBe(0);

    const { AppConfig } = await import("@/web/Config");
    AppConfig().ritualPrices = true;
    await press(NOTHING);
    expect(note.value?.text).toBe("screen_reading.nothing_found");
    await press(RITUAL);
    expect(marks.open).toBe(true);
    expect(marks.items).toMatchObject([{ x: 0, y: 0, w: 2, h: 3 }]);
  });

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

  it("offers the pricing mode for the tab", async () => {
    const { marks, note } = await start();
    await enter("HideoutShrine");
    await press(STASH);

    expect(marks.open).toBe(true);
    expect(note.value).toBeNull();
    expect(lastShown()?.buttons.map(({ id }) => id)).toEqual([
      "pricing-mode",
      "hide-marks",
    ]);
    await receive("MAIN->OVERLAY::reading-button", {
      id: "pricing-mode",
      canRead: true,
    });
    expect(sent).toContainEqual({
      name: "OVERLAY->MAIN::focus-overlay",
      payload: undefined,
    });
  });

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

  it.each([
    [true, "NotReadableError", "screen_reading.administrator"],
    [true, "AbortError", "screen_reading.failed"],
    [false, "NotReadableError", "screen_reading.failed"],
  ])(
    "names administrator rights as the cause: runs with them is %s, the error %s",
    async (isAdministrator, name, text) => {
      const { note } = await start();
      const { Host } = await import("@/web/background/IPC");
      Host.isAdministrator.value = isAdministrator;
      game.failure = new DOMException("Could not start video source", name);
      await press(PANEL);

      expect(note.value?.text).toBe(text);
      expect(game.readings).toBe(1);
      expect(sent).toContainEqual({
        name: "CLIENT->MAIN::log-entry",
        payload: {
          level: "warn",
          message: "Cannot read the game window: Could not start video source",
        },
      });
    },
  );

  it.each<[string, Setup, string]>([
    [
      "both features are off",
      { stash: { enabled: false }, rewards: false },
      "MapWharf",
    ],
    ["only stash prices is on in a map", { rewards: false }, "MapWharf"],
    [
      "the price overlay is off in a map",
      { config: { priceOverlay: false, ritualPrices: true } },
      "MapWharf",
    ],
    [
      "the price overlay is off in a hideout",
      { config: { priceOverlay: false } },
      "HideoutShrine",
    ],
    [
      "only Expedition prices is on in a town",
      { stash: { enabled: false } },
      "G_Endgame_Town",
    ],
    [
      "the system is not Windows, in a map",
      { userAgent: "(X11; Linux) Electron" },
      "MapWharf",
    ],
  ])("reads and shows nothing when %s", async (_, setup, area) => {
    const { marks } = await start(setup);
    await enter(area);
    await press(PANEL);

    expect([game.readings, marks.open]).toEqual([0, false]);
  });

  it("shows the buttons under the tab without a reading outside Windows", async () => {
    const { marks } = await start({ userAgent: "(X11; Linux) Electron" });
    await enter("HideoutShrine");
    await press(STASH);

    expect([marks.open, game.readings]).toEqual([true, 0]);
    expect(lastShown()?.buttons.map(({ id }) => id)).toEqual([
      "pricing-mode",
      "hide-marks",
    ]);
  });

  it.each([
    ["MapWharf", { ritual: true, stash: true }, "ritual"],
    ["HideoutShrine", { ritual: true, stash: true }, "stash"],
    ["MapWharf", { ritual: false, stash: true }, null],
    ["HideoutShrine", { ritual: true, stash: false }, null],
  ])(
    "shows the buttons in %s outside Windows with %o on at the place of: %s",
    async (area, { ritual, stash }, place) => {
      const { marks } = await start({
        userAgent: "(X11; Linux) Electron",
        stash: { enabled: stash },
        config: { ritualPrices: ritual },
      });
      await enter(area);
      await press(NOTHING);

      expect([marks.open, marks.ritual, game.readings]).toEqual([
        place !== null,
        place === "ritual",
        0,
      ]);
      const { useStashHighlights } = await import(
        "@/web/stash-prices/use-stash-highlights"
      );
      const bar = useStashHighlights().view.value.bar;
      const grid = ritualGrid(VIEW, RITUAL_PLACES[0]);
      // Above the first row of the window, and under the last one of the tab
      if (place) expect((bar?.top ?? 0) < grid.top).toBe(place === "ritual");
    },
  );

  it("reads the panel in another language", async () => {
    const { rows } = await start({ config: { language: "de" } });
    await enter("MapWharf");
    await press(PANEL);

    expect(rows.value).toHaveLength(5);
  });

  it("hides the prices when Expedition prices turns off", async () => {
    const { rows } = await start();
    await enter("MapWharf");
    await press(PANEL);
    expect(rows.value).toHaveLength(5);

    const { AppConfig } = await import("@/web/Config");
    Object.assign(AppConfig().widgets[0], { expeditionPrices: false });
    await nextTick();
    expect(rows.value).toEqual([]);
  });
});

describe("what main knows of the reading", () => {
  it("searches nothing until a gem's button is clicked", async () => {
    await start();
    await enter("MapWharf");
    await press(PANEL);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(trade.searched).toEqual([]);
  });

  it("gets the buttons on the screen, and a click searches its gem", async () => {
    const { rows } = await start();
    await enter("MapWharf");
    await press(PANEL);

    const shown = lastShown();
    expect(shown).toMatchObject({ closeOnClick: true, closeOnWheel: "any" });
    expect(shown?.buttons).toHaveLength(2);
    const [, nova] = rows.value;
    expect(shown?.buttons[0].y).toBeCloseTo(nova.top + 50);
    expect(shown?.buttons[0].x).toBeGreaterThan(100 + nova.left + nova.width);

    await receive("MAIN->OVERLAY::reading-button", {
      id: "row-2",
      canRead: false,
    });
    expect(trade.searched).toEqual(["Repulsion"]);
    expect(trade.askedBy).toBe("click");
    expect(lastShown()?.buttons).toHaveLength(1);

    await receive("MAIN->OVERLAY::reading-button", {
      id: "row-7",
      canRead: false,
    });
    expect(trade.searched).toHaveLength(1);
  });

  it("closes the reading when main says so, and tells main that nothing shows", async () => {
    const { rows, marks } = await start();
    await enter("MapWharf");
    await press(PANEL);
    await receive("MAIN->OVERLAY::close-reading", undefined);
    expect(rows.value).toEqual([]);
    expect(lastShown()).toBeNull();

    await enter("HideoutShrine");
    await press(STASH);
    expect(lastShown()).toMatchObject({
      buttons: [{ id: "pricing-mode" }, { id: "hide-marks" }],
      closeOnClick: false,
      closeOnWheel: "ctrl",
    });
    await receive("MAIN->OVERLAY::close-reading", undefined);
    expect(marks.open).toBe(false);
  });

  it("copies the clicked item of any tab in the pricing mode, and offers it again when the cursor left it", async () => {
    await start();
    await enter("HideoutShrine");
    await press(STASH);
    expect(lastShown()?.buttons.map(({ id }) => id)).toEqual([
      "pricing-mode",
      "hide-marks",
    ]);

    const { useStashHighlights } = await import(
      "@/web/stash-prices/use-stash-highlights"
    );
    const { usePricingMode } = await import(
      "@/web/stash-prices/use-pricing-mode"
    );
    const { view } = useStashHighlights();
    const states = () => view.value.boxes.map(({ id, state }) => [id, state]);
    await receive("MAIN->OVERLAY::reading-button", {
      id: "pricing-mode",
      canRead: true,
    });
    expect(states()).toEqual([["item-0-0", "offer"]]);

    usePricingMode().press("item-0-0");
    expect(sent).toContainEqual({
      name: "OVERLAY->MAIN::copy-item",
      payload: { id: "item-0-0", at: null },
    });
    expect(states()).toEqual([["item-0-0", "searching"]]);
    await receive("MAIN->OVERLAY::item-copied", {
      id: "item-0-0",
      text: "Item Class: Rings",
      area: { left: 0, top: 0, right: 0, bottom: 0 },
    });
    expect(states()).toEqual([["item-0-0", "failed"]]);

    await receive("MAIN->OVERLAY::close-reading", undefined);
    await press(STASH);
    expect(states()).toEqual([]);
  });
});

describe("the pricing mode after the player changed the tab", () => {
  const corner = { unit: "px" as const, left: 0, top: 0, cell: 0 };
  const otherTab = new SyntheticFrame(VIEW.width, VIEW.height)
    .gameWorld()
    .stash(stashGrid(VIEW, NORMAL_TAB, corner), 12, [
      { x: 4, y: 6, w: 1, h: 1 },
      { x: 8, y: 2, w: 2, h: 2 },
    ]);
  const click = async (canRead = true) => {
    await receive("MAIN->OVERLAY::reading-button", {
      id: "pricing-mode",
      canRead,
    });
  };

  async function open() {
    const started = await start();
    const { usePricingMode } = await import(
      "@/web/stash-prices/use-pricing-mode"
    );
    await enter("HideoutShrine");
    await press(STASH);
    expect(started.marks.items).toMatchObject([{ x: 0, y: 0, w: 2, h: 3 }]);
    return { ...started, isOn: usePricingMode().isOn };
  }

  it("has the items of the open tab, with one more reading", async () => {
    const { marks, isOn } = await open();
    game.image = otherTab;
    await click();

    expect(isOn.value).toBe(true);
    expect(marks.items).toMatchObject([
      { x: 8, y: 2, w: 2, h: 2 },
      { x: 4, y: 6, w: 1, h: 1 },
    ]);
    expect(game.readings).toBe(2);
  });

  it("shows that it reads the tab from the click until the picture is read", async () => {
    const { marks, isOn } = await open();
    let send = () => {};
    game.wait = new Promise((resolve) => (send = resolve));
    await click();
    expect([marks.reading, isOn.value]).toEqual([true, false]);

    send();
    await vi.advanceTimersByTimeAsync(0);
    expect([marks.reading, isOn.value]).toEqual([false, true]);
  });

  it("gives the game the focus when the marks go, as when the player enters another area", async () => {
    const { isOn } = await open();
    game.image = otherTab;
    await click();
    sent = [];
    await enter("MapWharf");

    expect(isOn.value).toBe(false);
    expect(sent.map(({ name }) => name)).toContain("OVERLAY->MAIN::focus-game");
  });

  it("uses the last picture when main allows no other one", async () => {
    const { marks, isOn } = await open();
    game.image = otherTab;
    await click(false);

    expect(isOn.value).toBe(true);
    expect(marks.items).toMatchObject([{ x: 0, y: 0, w: 2, h: 3 }]);
    expect(game.readings).toBe(1);
  });

  it.each([
    ["the stash is closed", null, "screen_reading.no_tab", false],
    ["the picture fails", new Error("denied"), "screen_reading.failed", true],
  ])("stays off when %s", async (_, failure, text, isOpen) => {
    const { marks, isOn, note } = await open();
    game.image = NOTHING;
    game.failure = failure;
    await click();

    expect(note.value?.text).toBe(text);
    expect([isOn.value, marks.open]).toEqual([false, isOpen]);
  });

  it("reads the window of a Ritual again", async () => {
    const { marks, isOn } = await open();
    const { AppConfig } = await import("@/web/Config");
    AppConfig().ritualPrices = true;
    await enter("MapWharf");
    await press(RITUAL);
    expect(marks.ritual).toBe(true);
    await click();

    expect([marks.ritual, isOn.value]).toEqual([true, true]);
    expect(game.readings).toBe(3);
  });

  it("copies the item at a cell of a Ritual without a box, and draws its box around it", async () => {
    const { marks } = await open();
    (await import("@/web/parser-settings")).connectParserSettings();
    const { AppConfig } = await import("@/web/Config");
    AppConfig().ritualPrices = true;
    await enter("MapWharf");
    await press(RITUAL);
    await click();
    const { usePricingMode } = await import(
      "@/web/stash-prices/use-pricing-mode"
    );
    const { pressAt } = usePricingMode();
    const { left, top, cell } = marks.grid;
    const at = { x: left + 11.5 * cell, y: top + 9.5 * cell };
    sent = [];
    pressAt(at.x, at.y);
    expect(sent).toContainEqual({
      name: "OVERLAY->MAIN::copy-item",
      payload: { id: "item-11-9", at: null },
    });

    const [x, y] = [window.screenX + at.x, window.screenY + at.y];
    await receive("MAIN->OVERLAY::item-copied", {
      id: "item-11-9",
      text: RareItem.rawText,
      area: { left: x, top: y, right: x, bottom: y },
    });
    expect(marks.items).toEqual([
      { x: 0, y: 0, w: 2, h: 3 },
      { x: 10, y: 6, w: 2, h: 4 },
    ]);
    const { usePicturePricer } = await import(
      "@/web/stash-prices/use-picture-pricer"
    );
    const { prices } = usePicturePricer();
    await nextTick();
    expect([...prices.value.keys()]).toEqual(["item-10-6"]);

    await press(RITUAL);
    await press(RITUAL);
    expect(prices.value.size).toBe(0);
  });

  /** Turns the pricing mode on in a Ritual with an item of 2 x 3 cells in its first corner. */
  async function openRitual() {
    const { marks } = await open();
    (await import("@/web/parser-settings")).connectParserSettings();
    const { AppConfig } = await import("@/web/Config");
    AppConfig().ritualPrices = true;
    await enter("MapWharf");
    await press(RITUAL);
    await click();
    const { usePricingMode } = await import(
      "@/web/stash-prices/use-pricing-mode"
    );
    sent = [];
    return { marks, mode: usePricingMode() };
  }

  it("keeps the boxes of a new picture of a Ritual when the copy of an earlier click ends late", async () => {
    const { marks, mode } = await openRitual();
    mode.press("item-0-0");
    await press(RITUAL);
    await press(RITUAL);
    const { items } = marks;
    expect(items).toMatchObject([{ x: 0, y: 0, w: 2, h: 3 }]);

    const { left, top, cell } = marks.grid;
    const [x, y] = [
      window.screenX + left + cell / 2,
      window.screenY + top + cell / 2,
    ];
    await receive("MAIN->OVERLAY::item-copied", {
      id: "item-0-0",
      text: RareItem.rawText,
      area: { left: x, top: y, right: x, bottom: y },
    });
    expect(marks.items).toBe(items);
  });

  it.each([
    ["the first column", -0.01, 5.5, "item-0-5"],
    ["the first row", 5.5, -0.01, "item-5-0"],
    ["another column", 7.99, 5.5, "item-8-5"],
    ["another row", 5.5, 7.99, "item-5-8"],
  ])(
    "copies the item of a Ritual whose first pixel has a click, which starts before its cell: %s",
    async (_, right, down, id) => {
      const { marks, mode } = await openRitual();
      const { left, top, cell } = marks.grid;
      mode.pressAt(left + right * cell, top + down * cell);
      expect(sent).toEqual([
        { name: "OVERLAY->MAIN::copy-item", payload: { id, at: null } },
      ]);
    },
  );

  it.each([
    [-0.1, 5.5],
    [5.5, -0.1],
    [12.1, 5.5],
    [5.5, 10.1],
  ])(
    "copies nothing outside the window of a Ritual: %d, %d",
    async (right, down) => {
      const { marks, mode } = await openRitual();
      const { left, top, cell } = marks.grid;
      const { items } = marks;
      mode.pressAt(left + right * cell, top + down * cell);
      expect([sent, marks.items]).toEqual([[], items]);
    },
  );

  it("copies nothing at a cell of a stash tab without a box", async () => {
    const { marks } = await open();
    await click();
    const { usePricingMode } = await import(
      "@/web/stash-prices/use-pricing-mode"
    );
    const { left, top, cell } = marks.grid;
    const { items } = marks;
    sent = [];
    usePricingMode().pressAt(left + 11.5 * cell, top + 9.5 * cell);
    expect([sent, marks.items]).toEqual([[], items]);
  });
});

describe("the button above the experience bar", () => {
  const withButton = { screenReading: screenReadingDefault() };
  const click = async () => {
    await receive("MAIN->OVERLAY::reading-button", {
      id: "open-prices",
      canRead: true,
    });
  };

  it("reads the window once per click, and is gone while the marks show", async () => {
    const { marks, button } = await start({ config: withButton });
    await enter("HideoutShrine");
    expect(button.value).not.toBeNull();
    expect(lastShown()).toMatchObject({
      buttons: [{ id: "open-prices" }],
      closeOnClick: false,
      closeOnWheel: "never",
    });

    game.image = STASH;
    await click();
    expect(game.readings).toBe(1);
    expect(marks.open).toBe(true);
    expect(button.value).toBeNull();

    await receive("MAIN->OVERLAY::reading-button", {
      id: "hide-marks",
      canRead: false,
    });
    expect(marks.open).toBe(false);
    expect(button.value).not.toBeNull();
    expect(game.readings).toBe(1);
  });

  // In 2000 x 1124 screenshots the Ritual tribute reaches 62 pixels to each side of the middle, the next counter starts 293
  // pixels right of it, and the flasks and charms end 400 pixels left of it
  it.each([
    ["left", false, -400, -62],
    ["right", true, 62, 293],
  ])(
    "is %s of the Ritual tribute, clear of what is beside it",
    async (_, buttonOnRight, from, to) => {
      await start({
        config: {
          screenReading: { ...screenReadingDefault(), buttonOnRight },
        },
      });
      await enter("HideoutShrine");
      // The overlay starts at 100, 50 on the screen
      const [{ x, width }] = lastShown()?.buttons ?? [];
      const left = (x - 100 - VIEW.width / 2) / VIEW.height;

      expect(left).toBeGreaterThan(from / 1124);
      expect(left + width / VIEW.height).toBeLessThan(to / 1124);
    },
  );

  it.each<[string, Setup, string, boolean]>([
    ["a hideout with stash prices", { rewards: false }, "HideoutShrine", true],
    ["a map without Expedition prices", { rewards: false }, "MapWharf", false],
    ["a map", { stash: { enabled: false } }, "MapWharf", true],
    [
      "a hideout without stash prices",
      { stash: { enabled: false } },
      "HideoutShrine",
      false,
    ],
    [
      "a hideout with its setting off",
      {
        config: {
          screenReading: { ...screenReadingDefault(), showButton: false },
        },
      },
      "HideoutShrine",
      false,
    ],
  ])("in %s", async (_, setup, area, isShown) => {
    const { button } = await start({ config: withButton, ...setup });
    await enter(area);

    expect(button.value !== null).toBe(isShown);
  });
});

describe("the note at a Remnant", () => {
  it("goes when the player presses the key", async () => {
    const { note, rows } = await start();
    await enter("ExpeditionLogBook_Reef");
    expect(note.value).not.toBeNull();
    await press(PANEL);

    expect(rows.value).not.toEqual([]);
    expect(note.value).toBeNull();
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
    await writeLog("a line of the running game");
    await press(NOTHING);

    expect(note.value?.text).toBe(`screen_reading.${text}`);
  });
});

// A game that is streamed from another computer writes no log here, and one that was closed writes no more lines
describe.each([
  ["no log file", true, null],
  ["no permission to read the log", false, null],
  ["the log of a game closed in a hideout", true, "HideoutShrine"],
  ["the log of a game closed in a map", true, "MapWharf"],
])("with %s", (_, readClientLog, lastArea) => {
  async function startWithoutArea(setup: Setup = {}) {
    const started = await start({
      ...setup,
      config: {
        readClientLog,
        ritualPrices: true,
        screenReading: screenReadingDefault(),
        ...setup.config,
      },
    });
    if (lastArea !== null) {
      await receive("MAIN->CLIENT::last-area", { line: areaLine(lastArea) });
    }
    return started;
  }

  const SHOWN: Array<[string, PixelImage, object]> = [
    ["an Expedition panel", PANEL, { rows: 5, open: false }],
    ["a Ritual", RITUAL, { rows: 0, open: true, ritual: true }],
    ["a stash", STASH, { rows: 0, open: true, ritual: false }],
  ];

  it.each(SHOWN)("finds %s with one key press", async (_, image, shown) => {
    const { rows, marks, note } = await startWithoutArea();
    await press(image);

    expect({ ...marks, rows: rows.value.length }).toMatchObject(shown);
    expect(note.value).toBeNull();
    expect(game.readings).toBe(1);
  });

  it.each(SHOWN)("finds %s with the button", async (_, image, shown) => {
    const { rows, marks, button } = await startWithoutArea();
    expect(button.value).not.toBeNull();
    game.image = image;
    await receive("MAIN->OVERLAY::reading-button", {
      id: "open-prices",
      canRead: true,
    });

    expect({ ...marks, rows: rows.value.length }).toMatchObject(shown);
    expect(button.value).toBeNull();
  });

  it.each<[string, PixelImage, Setup]>([
    ["stash", STASH, { rewards: false, config: { ritualPrices: false } }],
    ["Ritual", RITUAL, { rewards: false, stash: { enabled: false } }],
  ])("finds the items with only the %s prices on", async (_, image, setup) => {
    const { marks } = await startWithoutArea(setup);
    await press(image);

    expect(marks.items).toMatchObject([{ x: 0, y: 0, w: 2, h: 3 }]);
  });

  it.each([
    ["a stash", STASH],
    ["a Ritual", RITUAL],
  ])("copies the clicked item of %s in the pricing mode", async (_, image) => {
    await startWithoutArea();
    await press(image);
    await receive("MAIN->OVERLAY::reading-button", {
      id: "pricing-mode",
      canRead: true,
    });
    const { usePricingMode } = await import(
      "@/web/stash-prices/use-pricing-mode"
    );
    usePricingMode().press("item-0-0");

    expect(sent).toContainEqual({
      name: "OVERLAY->MAIN::copy-item",
      payload: { id: "item-0-0", at: null },
    });
  });

  it("names no single place in the message of a press that finds nothing", async () => {
    const { note } = await startWithoutArea();
    await press(NOTHING);

    expect(note.value?.text).toBe("screen_reading.nothing_found");
  });

  it("shows the buttons at the place of the tab outside Windows", async () => {
    const { marks } = await startWithoutArea({
      userAgent: "(X11; Linux) Electron",
    });
    await press(NOTHING);

    expect([marks.open, marks.ritual]).toEqual([true, false]);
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
    config: {
      screenReading: {
        ...screenReadingDefault(),
        hideStashNote: false,
        ...changes,
      },
    },
  });

  const onLinux = {
    ...reading({}),
    userAgent: "(X11; Linux) Electron",
  };

  it.each<[string, Setup, string | undefined]>([
    ["HideoutShrine", {}, "press_stash"],
    ["ExpeditionLogBook_Reef", {}, "press_remnant"],
    ["MapWharf", {}, undefined],
    ["MapHideoutShrine_Claimable", {}, undefined],
    ["G_Endgame_Town", {}, undefined],
    ["HideoutShrine", { stash: { enabled: false } }, undefined],
    ["HideoutShrine", onLinux, "press_stash"],
    ["ExpeditionLogBook_Reef", { rewards: false }, undefined],
    [
      "HideoutShrine",
      { config: { screenReading: screenReadingDefault() } },
      undefined,
    ],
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
      {
        config: {
          screenReading: {
            ...screenReadingDefault(),
            key: null,
            hideStashNote: false,
          },
          controller: { enabled: true, bindings: { "read-screen": [10] } },
        },
      },
      "press_stash",
    ],
    ["HideoutShrine", { config: { readClientLog: false } }, undefined],
  ])("shows a note in %s with %o: %s", async (area, setup, text) => {
    const { note } = await start(setup);
    await enter(area);

    expect(note.value?.text).toBe(text && `screen_reading.${text}`);
    expect(game.readings).toBe(0);
  });

  it.each(["HideoutShrine", "ExpeditionLogBook_Reef"])(
    "removes the note in %s after 5 seconds",
    async (area) => {
      const { note } = await start();
      await enter(area);
      await vi.advanceTimersByTimeAsync(4999);
      expect(note.value).not.toBeNull();
      await vi.advanceTimersByTimeAsync(1);

      expect(note.value).toBeNull();
    },
  );

  it("shows what a key press did not find for its whole time after the note", async () => {
    const { note } = await start();
    await enter("ExpeditionLogBook_Reef");
    await vi.advanceTimersByTimeAsync(4000);
    await press(NOTHING);
    await vi.advanceTimersByTimeAsync(7000);
    expect(note.value?.text).toBe("screen_reading.no_panel");
    await vi.advanceTimersByTimeAsync(1000);

    expect(note.value).toBeNull();
  });
});

describe("the prices that a controller asks for", () => {
  const focusEvents = () =>
    sent
      .splice(0)
      .map(({ name }) => name)
      .filter((name) => name.includes("focus"));
  const [TO_OVERLAY, TO_GAME] = [
    "OVERLAY->MAIN::focus-overlay",
    "OVERLAY->MAIN::focus-game",
  ];

  async function use() {
    const { pricesUse } = await import("@/web/controller/prices-use");
    const { usePricingMode } = await import(
      "@/web/stash-prices/use-pricing-mode"
    );
    return { pricesUse, mode: usePricingMode() };
  }

  async function showStash(byController = true) {
    const started = await start();
    await enter("HideoutShrine");
    await press(STASH, byController);
    return { ...started, ...(await use()) };
  }

  it("take the controller to the two buttons, then to the items, and one step back each time", async () => {
    const { marks, pricesUse, mode } = await showStash();
    expect(focusEvents()).toEqual([TO_OVERLAY]);
    expect(mode.isOn.value).toBe(false);

    mode.press("pricing-mode");
    await nextTick();
    expect(mode.isOn.value).toBe(true);
    pricesUse.value?.back();
    await nextTick();
    expect([mode.isOn.value, marks.open]).toEqual([false, true]);
    expect(focusEvents()).toEqual([TO_OVERLAY]);

    pricesUse.value?.back();
    await nextTick();
    expect([marks.open, pricesUse.value]).toEqual([false, null]);
    expect(focusEvents()).toEqual([TO_GAME]);
  });

  it("close at once from the pricing mode, with the cross or the button of the hotkey", async () => {
    const { marks, pricesUse, mode } = await showStash();
    mode.press("pricing-mode");
    pricesUse.value?.close();
    await nextTick();
    expect([marks.open, mode.isOn.value, pricesUse.value]).toEqual([
      false,
      false,
      null,
    ]);
    expect(focusEvents()).toContain(TO_GAME);
  });

  it("let the controller go when the user returns to the game, but not for a copy", async () => {
    const { marks, pricesUse, mode } = await showStash();
    mode.press("pricing-mode");
    mode.press("item-0-0");
    await receive("MAIN->OVERLAY::focus-change", {
      game: true,
      overlay: false,
    });
    expect(pricesUse.value).not.toBeNull();
    await receive("MAIN->OVERLAY::item-copied", {
      id: "item-0-0",
      text: null,
      area: { left: 0, top: 0, right: 0, bottom: 0 },
    });

    await receive("MAIN->OVERLAY::focus-change", {
      game: true,
      overlay: false,
    });
    expect([pricesUse.value, marks.open]).toEqual([null, true]);
  });

  it("send the mouse to the middle of the item that the controller selected, and only then", async () => {
    const cursor = await import("@/web/controller/cursor");
    const { mode, marks } = await showStash();
    mode.press("pricing-mode");
    sent = [];
    const selected = vi.spyOn(cursor, "cursorElement");
    selected.mockReturnValue(Object.create(null));
    mode.press("item-0-0");
    const { left, top, cell } = marks.grid;
    expect(sent).toContainEqual({
      name: "OVERLAY->MAIN::copy-item",
      payload: {
        id: "item-0-0",
        at: {
          x: Math.round(window.screenX + left + cell),
          y: Math.round(window.screenY + top + 1.5 * cell),
        },
      },
    });
  });

  it("send the mouse to the middle of a cell in a Ritual, since the middle of a box can be between two items", async () => {
    const cursor = await import("@/web/controller/cursor");
    const { marks } = await start({ config: { ritualPrices: true } });
    await enter("MapWharf");
    await press(RITUAL, true);
    const { mode } = await use();
    mode.press("pricing-mode");
    sent = [];
    const selected = vi.spyOn(cursor, "cursorElement");
    selected.mockReturnValue(Object.create(null));
    mode.press("item-0-0");
    const { left, top, cell } = marks.grid;
    expect(sent).toContainEqual({
      name: "OVERLAY->MAIN::copy-item",
      payload: {
        id: "item-0-0",
        at: {
          x: Math.round(window.screenX + left + 0.5 * cell),
          y: Math.round(window.screenY + top + 1.5 * cell),
        },
      },
    });
  });

  it("leave the focus with the game with a key", async () => {
    await showStash(false);
    expect(focusEvents()).toEqual([]);
    expect((await use()).pricesUse.value).toBeNull();
  });

  it("work for a Ritual", async () => {
    await start({ config: { ritualPrices: true } });
    await enter("MapWharf");
    await press(RITUAL, true);
    expect(focusEvents()).toEqual([TO_OVERLAY]);
  });

  it("let the controller search the gems of an Expedition, and keep the prices when it goes back", async () => {
    const { rows } = await start();
    await enter("MapWharf");
    await press(PANEL, true);
    expect(focusEvents()).toEqual([TO_OVERLAY]);
    const { pricesUse } = await use();
    pricesUse.value?.back();
    expect(focusEvents()).toEqual([TO_GAME]);
    expect([rows.value.length, pricesUse.value]).toEqual([5, null]);

    await press(PANEL, true);
    await press(PANEL, true);
    expect(focusEvents()).toEqual([TO_OVERLAY]);
    pricesUse.value?.close();
    await nextTick();
    expect([rows.value, focusEvents()]).toEqual([[], [TO_GAME]]);
  });
});

describe("the panel of a currency flip", () => {
  const setup = {
    config: {
      priceOverlay: true,
      screenReading: { ...screenReadingDefault(), showButton: false },
    },
  };
  const flipKey = async () => {
    await receive("MAIN->CLIENT::widget-action", {
      target: "read-exchange",
      byController: false,
    });
  };
  const startWithFlip = async () => {
    const reader = await start(setup);
    const { useCurrencyFlip } = await import(
      "@/web/currency-flip/use-currency-flip"
    );
    return { ...reader, flip: useCurrencyFlip() };
  };

  it("comes with one reading of its own hotkey, which shows no prices", async () => {
    const { rows, marks, note, flip } = await startWithFlip();
    game.image = STASH;
    await flipKey();
    expect(flip.isShown.value).toBe(true);
    expect(game.readings).toBe(1);
    expect([marks.open, rows.value, note.value]).toEqual([false, [], null]);
  });

  it("does not come with the hotkey of the prices, which work beside it", async () => {
    const { rows, flip } = await startWithFlip();
    await press(PANEL);
    expect(flip.isShown.value).toBe(false);
    expect(rows.value).toHaveLength(LINES.length);
    expect(lastShown()?.closeOnClick).toBe(true);
  });

  it("stays at a click and the wheel, and goes when main sends Escape or the player enters an area", async () => {
    const { flip } = await startWithFlip();
    game.image = NOTHING;
    await flipKey();
    expect(lastShown()).toEqual({
      buttons: [],
      closeOnClick: false,
      closeOnWheel: "never",
    });
    await receive("MAIN->OVERLAY::close-reading", undefined);
    expect(flip.isShown.value).toBe(false);
    expect(lastShown()).toBeNull();

    await flipKey();
    await enter("HideoutShrine");
    expect(flip.isShown.value).toBe(false);
  });
});
