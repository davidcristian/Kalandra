import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type EffectScope, effectScope } from "vue";
import type { IpcEvent } from "@ipc/types";
import { present } from "@specs/present";
import { Host } from "@/web/background/IPC";
import type { Config } from "@/web/Config";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

type ConfigModule = typeof import("@/web/Config");

// The modules of the window get the real config module in place of the mock in vitest.setup.ts
const actual = await vi.importActual<ConfigModule>("@/web/Config");
vi.resetModules();
vi.doMock("@/web/Config", () => actual);
const { PAUSE_MS, useAutosave } = await import("@/web/settings/autosave");
const { settingsDraft } = await import("@/web/settings/draft");
const { findWidget } = await import("@/web/settings/utils");

let sent: IpcEvent[];
let scope: EffectScope;
let autosave: ReturnType<typeof useAutosave>;
let isInField: boolean;
let receive: (contents: string) => void;

const copy = () => present(settingsDraft.copy.value);
const settings = () => present(findWidget("settings", actual.AppConfig()));

function savedConfigs(): Config[] {
  return sent.flatMap((event) =>
    event.name === "CLIENT->MAIN::save-config"
      ? [JSON.parse(event.payload.contents)]
      : [],
  );
}

beforeEach(async () => {
  vi.useFakeTimers();
  sent = [];
  isInField = false;
  vi.mocked(Host.sendEvent).mockImplementation((event) => {
    sent.push(event);
  });
  vi.mocked(Host.onEvent).mockImplementation((name, listener) => {
    if (name === "MAIN->CLIENT::config-changed") {
      const changed = listener as (event: { contents: string }) => void;
      receive = (contents) => {
        changed({ contents });
      };
    }
    return new AbortController();
  });
  vi.stubGlobal("document", {
    documentElement: { style: {} },
    activeElement: { matches: () => isInField },
  });
  await actual.initConfig();
  scope = effectScope();
  autosave = present(scope.run(() => useAutosave()));
  settings().wmWants = "show";
  settings().wmFlags.push("a-flag-from-after-the-copy");
  settingsDraft.open(actual.AppConfig());
});

afterEach(() => {
  scope.stop();
  settingsDraft.close(actual.AppConfig());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the automatic saving of the settings", () => {
  it("is on in a new install, and sends one save after a pause in the changes", () => {
    expect(autosave.isAutomatic.value).toBe(true);
    vi.advanceTimersByTime(10 * PAUSE_MS);
    expect(sent).toEqual([]);

    copy().overlayKey = "Alt + Space";
    vi.advanceTimersByTime(PAUSE_MS - 1);
    copy().fontSize = 20;
    vi.advanceTimersByTime(PAUSE_MS - 1);
    expect(sent).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(sent.map(({ name }) => name)).toEqual([
      "CLIENT->MAIN::save-config",
      "CLIENT->MAIN::update-host-config",
    ]);
    expect(savedConfigs()).toMatchObject([
      { overlayKey: "Alt + Space", fontSize: 20 },
    ]);
    expect(actual.AppConfig().fontSize).toBe(20);
  });

  it("keeps the window open, and its copy apart from the config, while the file has it closed", () => {
    settings().wmFlags = ["changed"];
    copy().fontSize = 20;
    vi.advanceTimersByTime(PAUSE_MS);

    expect(settings()).toMatchObject({ wmWants: "show", wmFlags: ["changed"] });
    expect(findWidget("settings", savedConfigs()[0])?.wmWants).toBe("hide");

    copy().fontSize = 21;
    expect(actual.AppConfig().fontSize).toBe(20);
    vi.advanceTimersByTime(PAUSE_MS);
    expect(savedConfigs().map(({ fontSize }) => fontSize)).toEqual([20, 21]);
  });

  it("stays open when main sends the save back, and takes the config of another page", () => {
    copy().fontSize = 20;
    vi.advanceTimersByTime(PAUSE_MS);
    const [own] = savedConfigs();
    copy().fontSize = 21;
    vi.advanceTimersByTime(PAUSE_MS);
    receive(JSON.stringify(own));
    expect(settings().wmWants).toBe("show");
    expect(actual.AppConfig().fontSize).toBe(21);

    receive(JSON.stringify({ ...own, fontSize: 30 }));
    expect(settings().wmWants).toBe("hide");
    expect(actual.AppConfig().fontSize).toBe(30);
  });

  it("waits until the user leaves a text field", () => {
    isInField = true;
    copy().accountName = "Na";
    copy().accountName = "Name#1234";
    vi.advanceTimersByTime(10 * PAUSE_MS);
    expect(sent).toEqual([]);

    autosave.leaveField();
    vi.advanceTimersByTime(PAUSE_MS);
    expect(savedConfigs()).toMatchObject([{ accountName: "Name#1234" }]);

    autosave.leaveField();
    vi.advanceTimersByTime(PAUSE_MS);
    expect(savedConfigs()).toHaveLength(1);
  });

  it("saves at once what waits when the window closes, with the window closed", () => {
    isInField = true;
    copy().fontSize = 20;
    settings().wmWants = "hide";
    autosave.flush();
    settingsDraft.close(actual.AppConfig());

    expect(settings().wmWants).toBe("hide");
    expect(savedConfigs()).toMatchObject([{ fontSize: 20 }]);
    vi.advanceTimersByTime(PAUSE_MS);
    expect(savedConfigs()).toHaveLength(1);
  });

  it("shows a new language at once, also after a save, and keeps it", () => {
    copy().fontSize = 20;
    vi.advanceTimersByTime(PAUSE_MS);
    settingsDraft.preview("language", "de");
    expect(actual.AppConfig().language).toBe("de");
    copy().language = "de";
    vi.advanceTimersByTime(PAUSE_MS);
    settingsDraft.close(actual.AppConfig());

    expect(actual.AppConfig().language).toBe("de");
  });

  it("saves that it is turned off, and nothing after that", () => {
    copy().autoSaveSettings = false;
    expect(autosave.isAutomatic.value).toBe(false);
    vi.advanceTimersByTime(PAUSE_MS);
    expect(savedConfigs()).toMatchObject([{ autoSaveSettings: false }]);

    copy().fontSize = 20;
    vi.advanceTimersByTime(PAUSE_MS);
    autosave.flush();
    expect(savedConfigs()).toHaveLength(1);
    copy().autoSaveSettings = true;
    vi.advanceTimersByTime(PAUSE_MS);
    expect(savedConfigs()[1]).toMatchObject({
      autoSaveSettings: true,
      fontSize: 20,
    });
  });

  it("waits for Save after an import, which replaces every setting", () => {
    settingsDraft.replace({ ...actual.defaultConfig(), fontSize: 30 });
    copy().overlayKey = "Alt + Space";
    vi.advanceTimersByTime(PAUSE_MS);
    autosave.flush();

    expect(autosave.isAutomatic.value).toBe(false);
    expect(sent).toEqual([]);
    settingsDraft.close(actual.AppConfig());
    settingsDraft.open(actual.AppConfig());
    expect(autosave.isAutomatic.value).toBe(true);
  });
});
