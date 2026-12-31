import { describe, expect, it, vi } from "vitest";
import type * as ConfigModule from "@/web/Config";
import { present } from "@specs/present";
import { Host } from "@/web/background/IPC";
import type { Widget } from "@/web/overlay/widgets";
import { gameWindowTitle, readableConfig } from "@/web/readable-config";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

// The test setup replaces the config module, and this test needs its real defaults
const actual = await vi.importActual<typeof ConfigModule>("@/web/Config");
const DEFAULTS = actual.defaultConfig();

/** Returns the config that the page uses for a saved one with these values. JSON leaves out a value of undefined. */
function read(values: Record<string, unknown>) {
  const saved = JSON.stringify({ ...DEFAULTS, ...values });
  return readableConfig(saved, DEFAULTS);
}

/** Returns what the page sends to main when it reads a saved config with these values: the lines for the log, and `copy` for each time it asks for a copy of the file. */
function sentFor(values: Record<string, unknown>): string[] {
  vi.mocked(Host.sendEvent).mockClear();
  read(values);
  return vi.mocked(Host.sendEvent).mock.calls.map(([event]) => {
    if (event.name === "CLIENT->MAIN::log-entry") {
      return `${event.payload.level} ${event.payload.message}`;
    }
    return event.name === "CLIENT->MAIN::config-repaired" ? "copy" : event.name;
  });
}

/** Returns the default of a widget type. */
function widgetDefault(wmType: string): Widget {
  return present(DEFAULTS.widgets.find((widget) => widget.wmType === wmType));
}

/** Returns the widget that the page uses for a saved one with these values. */
function readWidget(widget: object, configVersion = DEFAULTS.configVersion) {
  return read({ configVersion, widgets: [widget] }).widgets[0];
}

const STOPWATCH = {
  wmId: 9,
  wmType: "timer",
  wmTitle: "Boss",
  wmWants: "show",
  wmZorder: 3,
  wmFlags: ["invisible-on-blur"],
  anchor: { pos: "tl", x: 1, y: 2 },
  toggleKey: "F2",
  resetKey: null,
};

describe("readableConfig", () => {
  it("returns a saved config in order as it is", () => {
    expect(read({})).toEqual(JSON.parse(JSON.stringify(DEFAULTS)));
  });

  it.each(["th", "", "EN", 5, null, ["en"], { code: "en" }])(
    "uses English for the language %j, which has no data",
    (language) => {
      expect(read({ language }).language).toBe("en");
    },
  );

  it.each(["en", "ru", "cmn-Hant", "ko", "ja", "de", "es", "pt", "fr"])(
    "keeps the language %s",
    (language) => {
      expect(read({ language }).language).toBe(language);
    },
  );

  it("leaves the old name of Traditional Chinese to the step that renames it", () => {
    const saved = { language: "zh_TW", widgets: [STOPWATCH] };
    expect(read({ ...saved, configVersion: 11 }).language).toBe("zh_TW");
    expect(sentFor({ ...saved, configVersion: 11 })).toEqual([]);
    expect(read({ ...saved, configVersion: 12 }).language).toBe("en");
  });

  it("leaves a config from before the language setting without one, for the upgrade", () => {
    const config = read({ configVersion: 37, language: undefined });
    expect("language" in config).toBe(false);
  });

  it("uses English for a config without a language that is past that step", () => {
    const config = read({ configVersion: 38, language: undefined });
    expect(config.language).toBe("en");
  });

  it("leaves out each entry of the widgets and the commands that is no object", () => {
    const [widget] = DEFAULTS.widgets;
    const command = { text: "/hideout", hotkey: "F5", send: true };
    const config = read({
      widgets: [null, widget, "widget", 5, [widget]],
      commands: [null, command, "/exit", [command]],
    });
    expect(config.widgets).toEqual([JSON.parse(JSON.stringify(widget))]);
    expect(config.commands).toEqual([command]);
  });

  it.each([undefined, null, "commands", 5, { text: "/exit" }])(
    "reads the commands %j, which are no list, as none",
    (commands) => {
      expect(read({ commands }).commands).toEqual([]);
    },
  );

  it.each([undefined, null, 5, ["name"]])(
    "reads the account name %j as empty",
    (accountName) => {
      expect(read({ accountName }).accountName).toBe("");
    },
  );

  it.each([undefined, null, "off", []])(
    "gives a config with the controller %j the default one, and the same for the screen reading",
    (part) => {
      const config = read({ controller: part, screenReading: part });
      expect(config.controller).toEqual(DEFAULTS.controller);
      expect(config.screenReading).toEqual(DEFAULTS.screenReading);
    },
  );

  it("leaves the controller and the screen reading of an older config to their steps", () => {
    const config = read({
      configVersion: 50,
      controller: undefined,
      screenReading: null,
    });
    expect("controller" in config).toBe(false);
    expect("screenReading" in config).toBe(false);
  });

  it("gives a controller without its list of buttons the default ones, and keeps that it is on", () => {
    const { bindings } = DEFAULTS.controller;
    expect(read({ controller: { enabled: true } }).controller).toEqual({
      enabled: true,
      bindings,
    });
  });

  it("keeps the controller buttons that the user chose, also none for the overlay, and leaves out what is no list", () => {
    const bindings = { "price-check": [4, 5], "open-wiki": "L1" };
    expect(
      read({ controller: { enabled: true, bindings } }).controller,
    ).toEqual({ enabled: true, bindings: { "price-check": [4, 5] } });
  });

  it("leaves out the controller buttons of a command that are no list", () => {
    const command = { text: "/hideout", hotkey: "F5", send: true };
    const config = read({
      commands: [
        { ...command, buttons: "L1" },
        { ...command, buttons: [4] },
      ],
    });
    expect(config.commands).toEqual([command, { ...command, buttons: [4] }]);
  });

  it.each<[string, Record<string, unknown>]>([
    ["controller", { controller: undefined }],
    ["accountName", { accountName: 5 }],
    ["language", { language: "th" }],
    ["windowTitle", { windowTitle: 5 }],
    ["commands", { commands: { text: "/exit" } }],
    ["wmFlags", { widgets: [{ ...STOPWATCH, wmFlags: "menu::skip" }] }],
    // The < 51 step then adds it
    ["screenReading", { configVersion: 50, screenReading: "on" }],
  ])(
    "names the %s that it gives a default in main's log, and has main copy the file",
    (part, values) => {
      expect(sentFor(values)).toEqual([
        `warn The saved settings have no usable ${part}, so Kalandra uses its default`,
        "copy",
      ]);
    },
  );

  it.each<[string, Record<string, unknown>]>([
    ["widgets", { widgets: [STOPWATCH, null, "timer"] }],
    ["commands", { commands: [null] }],
    ["buttons", { commands: [{ text: "/exit", buttons: "L1" }] }],
    ["open-wiki", { controller: { bindings: { "open-wiki": "L1" } } }],
    ["toggleButtons", { widgets: [{ ...STOPWATCH, toggleButtons: 4 }] }],
    [
      "controllerButtons",
      {
        configVersion: 52,
        controller: undefined,
        screenReading: { controllerButtons: "L1" },
      },
    ],
  ])(
    "names the %s with a value that it leaves out in main's log, and has main copy the file",
    (part, values) => {
      expect(sentFor(values)).toEqual([
        `warn The saved settings have a value in ${part} that is not usable, so Kalandra leaves it out`,
        "copy",
      ]);
    },
  );

  it("has main copy the file once for several parts", () => {
    const sent = sentFor({ controller: null, commands: null });
    expect(sent).toHaveLength(3);
    expect(sent.filter((entry) => entry === "copy")).toHaveLength(1);
  });

  it.each([{}, { windowTitle: "" }, { windowTitle: " Path of Exile 2 " }])(
    "sends main nothing for a config with %j, of which no value is lost",
    (values) => {
      expect(sentFor(values)).toEqual([]);
    },
  );

  it.each([
    ["", "Path of Exile 2"],
    ["   ", "Path of Exile 2"],
    [5, "Path of Exile 2"],
    [null, "Path of Exile 2"],
    [" Path of Exile 2 ", "Path of Exile 2"],
    ["Path of Exile 2\n", "Path of Exile 2"],
    ["My Game", "My Game"],
  ])("reads the title of the game window %j as %j", (windowTitle, title) => {
    expect(read({ windowTitle }).windowTitle).toBe(title);
    expect(gameWindowTitle(windowTitle, "Path of Exile 2")).toBe(title);
  });
});

describe("the widgets of readableConfig()", () => {
  /** Returns the ids that the page uses for saved widgets with these ones. JSON leaves out an id of undefined. */
  const readIds = (...ids: unknown[]) =>
    read({ widgets: ids.map((wmId) => ({ ...STOPWATCH, wmId })) }).widgets.map(
      ({ wmId }) => wmId,
    );

  it.each([undefined, null, "4", 1.5, -1, 1e300, [4], {}])(
    "gives a widget with the id %j the next free one, and leaves the other ids",
    (wmId) => {
      expect(readIds(wmId, 1, 7, 3)).toEqual([8, 1, 7, 3]);
      expect(readIds(3, wmId, wmId)).toEqual([3, 4, 5]);
      expect(readIds(wmId)).toEqual([1]);
    },
  );

  it("leaves the id of the first widget that has it, and gives each later one another", () => {
    expect(readIds(2, 5, 2, 5, 2)).toEqual([2, 5, 6, 7, 8]);
  });

  it("names the id that it replaces in main's log, and has main copy the file", () => {
    const widgets = [STOPWATCH, { ...STOPWATCH, wmTitle: "Map" }];
    expect(sentFor({ widgets })).toEqual([
      "warn The saved settings have no usable wmId, so Kalandra uses the next free one",
      "copy",
    ]);
  });

  it.each(DEFAULTS.widgets.map(({ wmType }) => wmType))(
    "gives a %s widget without flags, or with a text there, the flags of its default",
    (wmType) => {
      const widget = widgetDefault(wmType);
      for (const wmFlags of [undefined, null, "menu::skip", {}]) {
        expect(readWidget({ ...widget, wmFlags }).wmFlags).toEqual(
          widget.wmFlags,
        );
      }
    },
  );

  // Without the flag, the overlay would show such a widget over the game at all times
  it.each(["timer", "notepad", "image-strip", "a-newer-type", undefined])(
    "hides a widget of the type %s without flags while the game is active",
    (wmType) => {
      const { wmFlags } = readWidget({ ...STOPWATCH, wmType, wmFlags: null });
      expect(wmFlags).toEqual(["invisible-on-blur"]);
    },
  );

  it("leaves out each flag that is no text", () => {
    const wmFlags = [null, "menu::skip", 5, ["hide-on-blur"]];
    expect(readWidget({ ...STOPWATCH, wmFlags }).wmFlags).toEqual([
      "menu::skip",
    ]);
  });

  it("gives the settings widget its title, and a widget that the user added an empty one", () => {
    const settings = widgetDefault("settings");
    expect(readWidget({ ...settings, wmTitle: null }).wmTitle).toBe(
      settings.wmTitle,
    );
    for (const wmType of ["stash-search", "timer", "a-newer-type"]) {
      const widget = { ...STOPWATCH, wmType, wmTitle: undefined };
      expect(readWidget(widget).wmTitle).toBe("");
    }
  });

  it.each([null, "1", undefined])(
    "puts a menu with the place %j back on top, where a widget that opens looks for one",
    (wmZorder) => {
      const menu = widgetDefault("menu");
      expect(readWidget({ ...menu, wmZorder }).wmZorder).toBe(menu.wmZorder);
    },
  );

  it.each(["menu", "library", "timer", "notepad", "image-strip"])(
    "gives a %s widget without a place on the screen one, which no other widget shares",
    (wmType) => {
      const widget = { ...STOPWATCH, wmType, anchor: undefined };
      const { widgets } = read({ widgets: [widget, widget] });
      const [first, second] = widgets.map((w) => Reflect.get(w, "anchor"));
      expect(first).toEqual({
        pos: expect.any(String),
        x: expect.any(Number),
        y: expect.any(Number),
      });
      expect(first).not.toBe(second);
    },
  );

  it.each([undefined, null, "Currency", 5, { id: 1 }])(
    "gives a stash search with the entries %j an empty list",
    (entries) => {
      const widget = { ...widgetDefault("stash-search"), entries };
      expect(readWidget(widget)).toEqual({ ...widget, entries: [] });
    },
  );

  it("leaves out each entry of a stash search that is no object, and the buttons of one that are no list", () => {
    const entry = { id: 1, name: "", text: "Jewel", hotkey: "F3" };
    const widget = widgetDefault("stash-search");
    const entries = [null, entry, "Jewel", { ...entry, buttons: 4 }];
    expect(readWidget({ ...widget, entries })).toEqual({
      ...widget,
      entries: [entry, entry],
    });
  });

  it("leaves out each image of an image strip that has no address", () => {
    const strip = { ...STOPWATCH, wmType: "image-strip" };
    const image = { id: 1, url: "a.png" };
    const images = [null, image, "a.png", { id: 2 }, { id: 3, url: 5 }];
    expect(readWidget({ ...strip, images })).toEqual({
      ...strip,
      images: [image],
    });
    expect(readWidget({ ...strip, images: null })).toEqual({
      ...strip,
      images: [],
    });
  });

  it("gives an item check without its map marks an empty list, and keeps the profile it has", () => {
    const widget = widgetDefault("item-check");
    const NO_MARKS = { profile: 1, showNewStats: false, selectedStats: [] };
    for (const maps of [undefined, null, "marks", []]) {
      expect(readWidget({ ...widget, maps })).toEqual({
        ...widget,
        maps: NO_MARKS,
      });
    }
    const maps = { profile: 2, showNewStats: true, selectedStats: null };
    expect(readWidget({ ...widget, maps })).toEqual({
      ...widget,
      maps: { ...maps, selectedStats: [] },
    });
  });

  it("leaves out each map mark that is no object", () => {
    const widget = widgetDefault("item-check");
    const mark = { ref: "Area contains two Unique Bosses", decision: "g--" };
    const maps = { profile: 1, showNewStats: false };
    const saved = { ...maps, selectedStats: [null, mark, "mark"] };
    expect(readWidget({ ...widget, maps: saved })).toEqual({
      ...widget,
      maps: { ...maps, selectedStats: [mark] },
    });
  });

  // The < 16 step reads a missing profile as a sign of marks that version 15 saved wrongly
  it("leaves the marks of a version 15 config without a profile as they are", () => {
    const maps = { showNewStats: false, selectedStats: [{ decision: "s--" }] };
    const widget = { ...widgetDefault("item-check"), maps };
    expect(readWidget(widget, 15)).toEqual(widget);
  });

  it.each([
    [32, true],
    [DEFAULTS.configVersion, false],
  ])(
    "gives the library of a version %i config without a profile the default one, with the options that a later step sets: %s",
    (configVersion, hasOptions) => {
      const widget = widgetDefault("library");
      for (const profiles of [undefined, null, {}, { chaos: "all" }]) {
        const read = readWidget({ ...widget, profiles }, configVersion);
        const { chaos } = Reflect.get(read, "profiles");
        expect(chaos).toMatchObject(
          Reflect.get(Reflect.get(widget, "profiles"), "chaos"),
        );
        expect("modOpts" in chaos).toBe(hasOptions);
      }
    },
  );

  it.each([
    ["price-check", "savedAugments", 35],
    ["stash-prices", "gridCorrection", 46],
    ["stash-prices", "trashThreshold", 47],
  ])(
    "gives a %s widget without %s its default from version %i on, and leaves it to the step before",
    (wmType, key, since) => {
      const widget = widgetDefault(wmType);
      const saved = { ...widget, [key]: null };
      expect(readWidget(saved, since)).toEqual(widget);
      expect(key in readWidget(saved, since - 1)).toBe(false);
    },
  );

  it("leaves out the controller buttons of a stopwatch that are no list", () => {
    const saved = { ...STOPWATCH, toggleButtons: "L1", resetButtons: [4] };
    expect(readWidget(saved)).toEqual({ ...STOPWATCH, resetButtons: [4] });
  });
});
