import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { HostConfig, IpcEvent } from "@ipc/types";
import {
  setupClientStringLoaderMock,
  setupFetchMock,
} from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { Host } from "@/web/background/IPC";
import type { Config } from "@/web/Config";
import type { ItemCheckWidget } from "@/web/item-check/widget";
import { convertTextMarks } from "@/web/map-check/saved-marks";
import type { ImageStripWidget, StopwatchWidget } from "@/web/overlay/widgets";
import { requireWidget } from "@/web/settings/utils";
import {
  configOfVersion,
  copyOf,
  CURRENT,
  OLDEST,
  realConfig as actual,
  upgradedCopy,
} from "./config-of-version";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

/** Versions of files in saved-configs/, and ones between them whose steps read a part of the config. */
const VERSIONS = [2, 3, 7, 10, 15, 32, 36, 46, 52, 54, 57, CURRENT];

/** What a person can leave in place of a part: nothing at all, or a value of another form. */
const MISSING = Symbol("missing");
const DAMAGE = [MISSING, null, "text", {}, [null]];

type Place = Array<string | number>;

/** Returns a config as the app saved it in this version, with a stopwatch and an image strip. */
function savedConfig(version: number): Config {
  const config = configOfVersion(version);
  const added = {
    wmTitle: "",
    wmWants: "hide" as const,
    wmZorder: null,
    wmFlags: ["invisible-on-blur"],
    anchor: { pos: "tl", x: 5, y: 5 },
  };
  const timer: StopwatchWidget = {
    ...added,
    wmId: 70,
    wmType: "timer",
    toggleKey: "F2",
    toggleButtons: [4],
    resetKey: null,
  };
  const strip: ImageStripWidget = {
    ...added,
    wmId: 71,
    wmType: "image-strip",
    images: [{ id: 1, url: "a.png" }],
  };
  config.widgets.push(timer, strip);
  return copyOf(config);
}

/** Returns the place of each value in the config, with one entry of each list inside it, but not of the two that main checks. */
function placesIn(value: unknown, at: Place = []): Place[] {
  if (typeof value !== "object" || value === null) return [];
  const isInnerList = Array.isArray(value) && String(at) !== "widgets";
  const parts = Object.entries(value).slice(0, isInnerList ? 1 : undefined);
  return parts.flatMap(([key, part]) => {
    const place = [...at, Array.isArray(value) ? Number(key) : key];
    const isChecked = key === "configVersion" || String(place) === "widgets";
    return [...(isChecked ? [] : [place]), ...placesIn(part, place)];
  });
}

function damage(config: Config, place: Place, value: unknown) {
  const last = place[place.length - 1];
  const owner = place
    .slice(0, -1)
    .reduce<object>((part, key) => Reflect.get(part, key), config);
  if (value === MISSING) Reflect.deleteProperty(owner, last);
  else Reflect.set(owner, last, value);
}

/** Returns the text of the value at a place in the config, or undefined where there is none. */
function textAt(config: Config, place: Place): string | undefined {
  const value = place.reduce<unknown>(
    (part, key) =>
      typeof part === "object" && part !== null
        ? Reflect.get(part, key)
        : undefined,
    config,
  );
  return JSON.stringify(value);
}

/** Returns whether each widget has a number as its id that no other one has. */
function hasOwnIds({ widgets }: Config): boolean {
  const ids = new Set(widgets.map(({ wmId }) => wmId));
  return ids.size === widgets.length && [...ids].every(Number.isInteger);
}

/** Loads this saved config, and returns the config that the page uses and the names of the events that it sends to main. */
async function load(config: Config) {
  vi.mocked(Host.getConfig).mockResolvedValueOnce(JSON.stringify(config));
  sent.length = 0;
  await actual.initConfig();
  return {
    loaded: copyOf(actual.AppConfig()),
    events: sent.map(({ name }) => name),
  };
}

/** Starts the page with this saved config, as main.ts and the overlay do, and returns what it sends to main. */
async function start(config: Config): Promise<HostConfig> {
  await load(config);
  const current = actual.AppConfig();
  const itemCheck = requireWidget<ItemCheckWidget>("item-check", current);
  convertTextMarks(itemCheck.maps.selectedStats, () => []);
  // Their hotkeys and buttons go to main only while they are on
  current.priceOverlay = true;
  current.controller.enabled = true;
  sent.length = 0;
  actual.pushHostConfig();
  return sent.flatMap((event) =>
    event.name === "CLIENT->MAIN::update-host-config" ? [event.payload] : [],
  )[0];
}

const sent: IpcEvent[] = [];

const LOG = "CLIENT->MAIN::log-entry";
const REPAIRED = "CLIENT->MAIN::config-repaired";

describe("a saved config", () => {
  beforeAll(async () => {
    vi.stubGlobal("document", { documentElement: { style: {} } });
    // The searches of the stash take their text from the game data, which loads before the settings go to main
    setupClientStringLoaderMock();
    setupFetchMock();
    await init("en");
  });

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(Host.sendEvent).mockImplementation((event) => {
      sent.push(event);
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it(
    "of each version loads as its steps return it, with no log line and no copy of the file",
    { timeout: 30_000 },
    async () => {
      for (let version = OLDEST; version <= CURRENT; version++) {
        const saved = savedConfig(version);
        const { loaded, events } = await load(saved);
        expect(events, `version ${version}`).toEqual([]);
        expect(loaded).toEqual(upgradedCopy(saved));
      }
    },
  );

  it(
    "keeps a value of another form, or main logs the part and copies the file, and the result needs no repair",
    { timeout: 30_000 },
    async () => {
      const saved = savedConfig(CURRENT);
      const wrong: string[] = [];
      for (const place of placesIn(saved)) {
        // validFontSize() reads any value of the font size
        if (String(place) === "fontSize") continue;
        for (const value of ["text", {}, [null]]) {
          const config = copyOf(saved);
          damage(config, place, value);
          const { loaded, events } = await load(config);
          const isKept = textAt(loaded, place) === JSON.stringify(value);
          const isReported =
            events.includes(LOG) &&
            events.filter((name) => name === REPAIRED).length === 1;
          const { events: afterSave } = await load(loaded);
          if (isKept === isReported || afterSave.length > 0)
            wrong.push(`${place.join(".")}: ${JSON.stringify(value)}`);
        }
      }
      expect(wrong).toEqual([]);
    },
  );

  it.each(VERSIONS)(
    "starts the page and sends the settings to main, whichever part of version %i is missing or has another form",
    { timeout: 30_000 },
    async (version) => {
      const saved = savedConfig(version);
      expect(saved.configVersion).toBe(version);
      const failed: string[] = [];
      for (const place of placesIn(saved)) {
        for (const value of DAMAGE) {
          const config = copyOf(saved);
          damage(config, place, value);
          try {
            const { shortcuts } = await start(config);
            if (!Array.isArray(shortcuts))
              failed.push(`${place.join(".")}: no settings`);
            if (!hasOwnIds(actual.AppConfig()))
              failed.push(`${place.join(".")}: a widget without its own id`);
          } catch (error) {
            failed.push(`${place.join(".")}: ${String(error)}`);
          }
        }
      }
      expect(failed).toEqual([]);
    },
  );
});
