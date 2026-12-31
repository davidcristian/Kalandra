import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { present } from "@specs/present";
import { Host } from "@/web/background/IPC";
import type { Config } from "@/web/Config";
import {
  configOfVersion,
  copyOf,
  CURRENT,
  OLDEST,
  realConfig,
  upgradedCopy,
} from "./config-of-version";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

type Saved = Record<string, unknown>;
type SavedConfig = Saved & { widgets: Saved[] };

/** Returns the first widget of a type. */
function widgetOf({ widgets }: SavedConfig, wmType: string): Saved {
  return present(widgets.find((widget) => widget.wmType === wmType));
}

/** Returns a part of a config or a widget, which is an object. */
function partOf(owner: Saved, key: string): Saved {
  return present(owner[key]) as Saved;
}

/** Returns a widget as the user has it after adding one of this type and moving it. */
function addedWidget(wmId: number, wmType: string, parts: Saved): Saved {
  return {
    wmId,
    wmType,
    wmTitle: "Mine",
    wmWants: "show",
    wmZorder: 7,
    wmFlags: [],
    anchor: { pos: "tr", x: 80, y: 12.5 },
    ...parts,
  };
}

const COUNTS_AS = {
  valueWarning: "",
  valueDanger: "",
  valueDesirable: "",
  invert: false,
};

/** The columns of the library as version 0.14.0 saved them, without `generation`. */
const LIBRARY_PROFILES = {
  chaos: {
    refName: true,
    itemLevel: true,
    rarity: true,
    sockets: true,
    mods: true,
    addedMods: false,
    removedMods: true,
    keep: { explicit: true, implicit: true, enchant: false, augment: false },
    modOpts: { name: true, tier: false, roll: true, ref: true, type: true },
  },
};

const SCREEN_READING_51 = {
  key: "F7",
  searchKey: "F8",
  hideStashNote: true,
  hideRemnantNote: true,
};

/** What the last version before a step saved in another place, under another name or in another form than that step leaves. */
const OLDER_FORMS: Array<
  [version: number, form: string, change: (config: SavedConfig) => void]
> = [
  [
    2,
    "map marks with a matchRef and a text for each decision",
    (config) => {
      widgetOf(config, "map-check").selectedStats = [
        { ...COUNTS_AS, matchRef: "Area is haunted", valueWarning: "-10" },
      ];
    },
  ],
  [
    3,
    "an image without an id",
    (config) => {
      const images = [{ url: "app-file://b.png" }];
      config.widgets.push(addedWidget(80, "image-strip", { images }));
    },
  ],
  [
    4,
    "a command without send",
    (config) => {
      config.commands = [{ text: "/dance", hotkey: "F4" }];
    },
  ],
  [
    5,
    "the state of the rate limits as a log level",
    (config) => {
      config.logLevel = "debug";
    },
  ],
  [
    6,
    "the marks on the map check itself, and its hotkey beside the widgets",
    (config) => {
      config.mapCheckKey = "F7";
      widgetOf(config, "map-check").selectedStats = [
        { ...COUNTS_AS, matcher: "Area is haunted", valueDanger: "+" },
      ];
    },
  ],
  [
    7,
    "marks with a text for each decision, and nothing else in maps",
    (config) => {
      widgetOf(config, "item-check").maps = {
        selectedStats: [
          { ...COUNTS_AS, matcher: "Area is haunted", valueDesirable: "+" },
        ],
      };
    },
  ],
  [
    9,
    "the hotkeys of the price check beside the widgets",
    (config) => {
      Object.assign(config, {
        priceCheckKey: "F8",
        priceCheckKeyHold: "Alt",
        priceCheckLocked: null,
        showSeller: "account",
        searchStatRange: 25,
        priceCheckShowCursor: false,
      });
    },
  ],
  [
    11,
    "the first name of Traditional Chinese",
    (config) => {
      config.language = "zh_TW";
    },
  ],
  [
    13,
    "images with a protocol, and the hotkeys of the wiki beside the widgets",
    (config) => {
      const images = [{ id: 4, url: "app-file://b.png" }];
      config.widgets.push(addedWidget(80, "image-strip", { images }));
      Object.assign(config, { wikiKey: "Alt + W", craftOfExileKey: "F3" });
    },
  ],
  [
    14,
    "marks with a decision as a word, and no profile",
    (config) => {
      widgetOf(config, "item-check").maps = {
        showNewStats: true,
        selectedStats: ["danger", "warning", "desirable", "seen"].map(
          (decision) => ({ matcher: `Area is ${decision}`, decision }),
        ),
      };
    },
  ],
  [
    15,
    "marks without a profile, and two hotkeys beside the widgets",
    (config) => {
      Reflect.deleteProperty(widgetOf(config, "delve-grid"), "toggleKey");
      Reflect.deleteProperty(
        partOf(widgetOf(config, "item-check"), "maps"),
        "profile",
      );
      Object.assign(config, { delveGridKey: "F9", itemCheckKey: "F10" });
    },
  ],
  [
    17,
    "the trade site as a language",
    (config) => {
      Object.assign(config, { preferredTradeSite: "ru", language: "ru" });
    },
  ],
  [
    18,
    "the settings that only Awakened PoE Trade has",
    (config) => {
      Object.assign(config, { language: "cmn-Hant", realm: "pc-garena" });
      config.useIntlSite = false;
      const priceCheck = widgetOf(config, "price-check");
      Object.assign(priceCheck, { merchantOnly: true, defaultCurrency: null });
    },
  ],
  [
    21,
    "a stash search without its switch, and no logKeys",
    (config) => {
      Reflect.deleteProperty(config, "logKeys");
      const entries = [{ id: 1, name: "", text: "Reflect", hotkey: "F3" }];
      config.widgets.push(addedWidget(80, "stash-search", { entries }));
    },
  ],
  [
    22,
    "the first name of a flag, and a flag of the settings",
    (config) => {
      config.widgets.push(
        addedWidget(80, "timer", { wmFlags: ["skip-menu", "hide-on-blur"] }),
      );
      widgetOf(config, "settings").wmFlags = [
        "invisible-on-blur",
        "settings::widget=4",
      ];
    },
  ],
  [
    25,
    "a filter generator with its rules, and one more widget after it",
    (config) => {
      const entries = [
        {
          id: 1,
          name: "Flasks",
          identifiers: [{ key: "BaseType", value: "Life Flask" }],
          action: "hide",
        },
      ];
      const parts = { filtersFolder: "C:\\filters", entries };
      config.widgets.push(
        addedWidget(80, "filter-generator", parts),
        addedWidget(81, "timer", {}),
      );
    },
  ],
  [
    29,
    "the library that version 0.14.0 saved before the step that adds it",
    (config) => {
      config.widgets.push(
        addedWidget(80, "library", {
          logItemKey: "F4",
          libraryOutputPath: "C:\\library",
          profiles: LIBRARY_PROFILES,
        }),
      );
    },
  ],
  [
    32,
    "a library profile without generation, and no name of the selected one",
    (config) => {
      const library = widgetOf(config, "library");
      Reflect.deleteProperty(library, "selectedProfile");
      library.profiles = LIBRARY_PROFILES;
    },
  ],
  [
    35,
    "two libraries, and no overlayAlwaysClose",
    (config) => {
      Reflect.deleteProperty(config, "overlayAlwaysClose");
      const library = widgetOf(config, "library");
      Object.assign(library, { logItemKey: "F4" });
      config.widgets.push({ ...library, wmId: 80, logItemKey: "F9" });
    },
  ],
  [
    36,
    "marks by a text, also one that is not English",
    (config) => {
      partOf(widgetOf(config, "item-check"), "maps").selectedStats = [
        { matcher: "Area contains two Unique Bosses", decision: "d--" },
        { matcher: "Spieler sind verflucht", decision: "-w-" },
      ];
    },
  ],
  [
    37,
    "none of the settings that the first defaults lack",
    (config) => {
      for (const key of ["language", "restoreClipboard", "clientLog"])
        Reflect.deleteProperty(config, key);
      Reflect.deleteProperty(config, "gameConfig");
      widgetOf(config, "item-check").craftOfExileKey = "F3";
    },
  ],
  [
    39,
    "a default stash search by its text",
    (config) => {
      const entries = [
        { id: 1, name: "", text: '"Martial Weapon"', hotkey: "F3" },
      ];
      config.widgets.push(addedWidget(80, "stash-search", { entries }));
    },
  ],
  [
    40,
    "a Delve grid, and a sheet of the first game beside an own image",
    (config) => {
      const images = [
        { id: 1, url: "syndicate.jpg" },
        { id: 2, url: "b.png" },
      ];
      config.widgets.push(addedWidget(80, "image-strip", { images }));
      widgetOf(config, "delve-grid").toggleKey = "F9";
    },
  ],
  [
    41,
    "the augments of martial weapons under their first name",
    (config) => {
      widgetOf(config, "price-check").savedAugments = {
        maritalWeapon: ["Iron Rune", null],
        armour: [],
      };
    },
  ],
  [
    42,
    "mod options in each profile of the library",
    (config) => {
      const { chaos } = LIBRARY_PROFILES;
      const profiles = { chaos, single: { ...chaos, addedMods: true } };
      widgetOf(config, "library").profiles = profiles;
    },
  ],
  [
    45,
    "stash prices without a grid correction",
    (config) => {
      const stash = widgetOf(config, "stash-prices");
      Object.assign(stash, { enabled: true, tabName: "sale" });
    },
  ],
  [
    46,
    "stash prices without a threshold",
    (config) => {
      const gridCorrection = { unit: "percent", left: 1, top: -2, cell: 0.5 };
      const stash = widgetOf(config, "stash-prices");
      Object.assign(stash, { toggleKey: "F7", gridCorrection });
    },
  ],
  [
    47,
    "a mark that has another name on a Waystone",
    (config) => {
      partOf(widgetOf(config, "item-check"), "maps").selectedStats = [
        { ref: "#% increased Gold found in Map", decision: "g--" },
      ];
    },
  ],
  [
    50,
    "the hotkey of the screen reading at the stash prices",
    (config) => {
      widgetOf(config, "stash-prices").toggleKey = "F7";
    },
  ],
  [
    51,
    "a screen reading without controller buttons",
    (config) => {
      config.screenReading = SCREEN_READING_51;
    },
  ],
  [
    53,
    "the controller buttons at the screen reading",
    (config) => {
      const controllerButtons = [4, 5];
      config.screenReading = { ...SCREEN_READING_51, controllerButtons };
    },
  ],
  [
    54,
    "a controller without buttons for the overlay",
    (config) => {
      const bindings = { "price-check": [4], "read-screen": [] };
      config.controller = { enabled: true, bindings };
    },
  ],
  [
    57,
    "the hotkey and the buttons that searched each reward",
    (config) => {
      config.screenReading = SCREEN_READING_51;
      const bindings = { "overlay": [], "search-rewards": [4, 6] };
      config.controller = { enabled: true, bindings };
    },
  ],
  [
    67,
    "the experimental features as a list",
    (config) => {
      Object.assign(config, {
        enableAlphas: true,
        alphas: ["library", "beta-coe"],
      });
    },
  ],
  [
    69,
    "the last currency and listing type",
    (config) => {
      Object.assign(widgetOf(config, "price-check"), {
        rememberCurrency: "divine",
        rememberListingType: true,
        defaultCurrency: "exalted",
      });
    },
  ],
  [
    74,
    "the settings of the searches at the stash prices",
    (config) => {
      config.alternativePricing = true;
      Object.assign(widgetOf(config, "stash-prices"), {
        anchor: { pos: "br", x: 90, y: 88 },
        tabName: "sale",
        intervalMinutes: 30,
        searchBudget: 100,
        maxItems: 576,
        quadTab: true,
        captureEnabled: false,
        wmFlags: ["invisible-on-blur"],
      });
    },
  ],
];

/** Each widget type with the first and the last version that saves it. */
const TYPES: Array<[wmType: string, since: number, until?: number]> = [
  ["menu", 2],
  ["price-check", 2],
  ["stash-search", 2],
  ["timer", 2],
  ["map-check", 2, 6],
  ["image-strip", 3],
  ["delve-grid", 3, 40],
  ["item-check", 7],
  ["settings", 10],
  ["item-search", 12],
  ["filter-generator", 20, 25],
  ["experience-tracker", 29],
  ["notepad", 29],
  // Version 0.14.0 saved it in version 29, before the step that adds it
  ["library", 29],
  ["stash-prices", 45],
  ["appraiser", 75],
];

/** Returns the widgets that a user can add in this version, and those of a type that only some of its releases had, as it saves them. */
function addedWidgets(version: number): Saved[] {
  const hotkeys = version < 13 ? {} : { toggleKey: "F2", resetKey: null };
  const names = version < 13 ? {} : { name: "Mine", hotkey: "F3" };
  const buttons = (key: string) => (version < 54 ? {} : { [key]: [4, 5] });
  const imageId = version < 4 ? {} : { id: 3 };
  const url = version < 14 ? "app-file://b.png" : "b.png";
  const widgets = [
    addedWidget(80, "timer", { ...hotkeys, ...buttons("toggleButtons") }),
    addedWidget(81, "stash-search", {
      entries: [{ id: 1, text: "Reflect", ...names, ...buttons("buttons") }],
    }),
    addedWidget(82, "image-strip", { images: [{ ...imageId, url }] }),
    addedWidget(83, "filter-generator", {
      filtersFolder: "",
      entries: [{ id: 1, name: "", identifiers: [], action: "hide" }],
    }),
    addedWidget(84, "notepad", { notepadBody: "Buy maps", notepadSize: 1 }),
  ];
  if (version === 29) {
    const library = { logItemKey: "F4", libraryOutputPath: null };
    const profiles = LIBRARY_PROFILES;
    widgets.push(addedWidget(85, "library", { ...library, profiles }));
  }
  return widgets.filter(({ wmType }) => typesOf(version).has(wmType));
}

function typesOf(version: number): Set<unknown> {
  const types = TYPES.filter(
    ([, since, until = CURRENT]) => since <= version && version <= until,
  );
  return new Set(types.map(([wmType]) => wmType));
}

const sent: string[] = [];

/** Loads a saved config, and returns the config that the page uses. `sent` then has the names of the events for main. */
async function load(config: Config): Promise<Config> {
  vi.mocked(Host.getConfig).mockResolvedValueOnce(JSON.stringify(config));
  await realConfig.initConfig();
  return copyOf(realConfig.AppConfig());
}

/** Returns a config of this version after a change of values that `Config` has no type for. */
function changedConfig(
  version: number,
  change: (config: SavedConfig) => void,
): Config {
  const config = configOfVersion(version);
  change(config as Config & SavedConfig);
  return copyOf(config);
}

describe("a saved config that has a value in the form of its version", () => {
  beforeAll(() => {
    vi.stubGlobal("document", { documentElement: { style: {} } });
  });

  beforeEach(() => {
    sent.length = 0;
    vi.mocked(Host.sendEvent).mockImplementation(({ name }) => {
      sent.push(name);
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
    vi.mocked(Host.sendEvent).mockReset();
  });

  it.each(OLDER_FORMS)(
    "loads version %i with %s as its steps return it, with no log line and no copy of the file",
    async (version, _form, change) => {
      const saved = changedConfig(version, change);
      expect(saved.configVersion).toBe(version);

      const loaded = await load(saved);

      expect(sent).toEqual([]);
      expect(loaded).toEqual(upgradedCopy(saved));
      // Without the value, the steps return another config
      expect(loaded).not.toEqual(upgradedCopy(configOfVersion(version)));
    },
  );

  it("loads the widgets of every type that each version has as its steps return them", async () => {
    for (let version = OLDEST; version <= CURRENT; version++) {
      const saved = changedConfig(version, ({ widgets }) => {
        widgets.push(...addedWidgets(version));
      });
      const types = new Set(saved.widgets.map(({ wmType }) => wmType));
      expect(types, `version ${version}`).toEqual(typesOf(version));

      const loaded = await load(saved);

      expect(sent, `version ${version}`).toEqual([]);
      expect(loaded).toEqual(upgradedCopy(saved));
    }
  });
});
