import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { present } from "@specs/present";
import { Host } from "@/web/background/IPC";
import type { Config } from "@/web/Config";
import type { StashSearchWidget } from "@/web/stash-search/widget";

// PriceTrend.vue imports vue3-apexcharts, which reads window when it loads; no test draws a chart
vi.mock("vue3-apexcharts", () => ({ default: {} }));

type ConfigModule = typeof import("@/web/Config");

// The real config module in place of the mock in vitest.setup.ts
const actual = await vi.importActual<ConfigModule>("@/web/Config");
vi.resetModules();
vi.doMock("@/web/Config", () => actual);
const { convertSettings, useSettingsImport } = await import(
  "@/web/settings/import-settings"
);
const { settingsDraft } = await import("@/web/settings/draft");
const { saveSettings } = await import("@/web/settings/save-settings");

type Saved = Record<string, unknown> & {
  widgets: Array<Record<string, unknown>>;
};

const VENDOR = {
  id: 1,
  name: "Movement",
  text: '"30%.*movement"',
  hotkey: "Ctrl + 1",
};

/** Returns a config as Exiled Exchange 2 1.0 saves it, whose versions 36 and 37 are not those of Kalandra. */
function theirSettings(change: (config: Saved) => void = () => {}): string {
  const file = path.resolve(__dirname, "../../saved-configs/version-32.json");
  const config: Saved = JSON.parse(fs.readFileSync(file, "utf8"));
  const find = (type: string) =>
    present(config.widgets.find((w) => w.wmType === type));
  const priceCheck = find("price-check");
  delete priceCheck.rememberListingType;
  delete priceCheck.rememberCurrency;
  Object.assign(priceCheck, {
    listingType: "available",
    defaultCurrency: "divine",
    showItemCheck: true,
    savedAugments: {},
  });
  find("item-check").filterBladeKey = null;
  config.widgets.push({
    ...find("stash-search"),
    wmId: 90,
    wmTitle: "Vendor",
    entries: [VENDOR],
  });
  Object.assign(config, { configVersion: 37, hideOverlayOnBlur: false });
  change(config);
  return JSON.stringify(config);
}

const widgetIds = (config: Config) => config.widgets.map(({ wmId }) => wmId);
const settingsOf = (config: Config) =>
  present(config.widgets.find((w) => w.wmType === "settings"));

beforeEach(() => {
  vi.stubGlobal("document", { documentElement: { style: {} } });
  vi.mocked(Host.sendEvent).mockReset();
  actual.updateConfig(actual.defaultConfig());
  settingsDraft.open(actual.AppConfig());
});

describe("convertSettings", () => {
  it("keeps the searches of the stash and brings the rest to this version", () => {
    const config = convertSettings(theirSettings(), 1);

    expect(config.configVersion).toBe(actual.defaultConfig().configVersion);
    const vendor = config.widgets.find((w) => w.wmTitle === "Vendor");
    expect((vendor as StashSearchWidget).entries).toEqual([VENDOR]);
    expect(
      config.widgets.find((w) => w.wmType === "price-check"),
    ).toMatchObject({
      listingType: "available",
      defaultCurrency: "divine",
      showItemCheck: true,
    });
  });

  it("runs the steps whose numbers the other app uses for its own", () => {
    // The < 36 step adds it
    const without = theirSettings((config) => {
      delete config.overlayAlwaysClose;
    });
    expect(convertSettings(without, 1).overlayAlwaysClose).toBe(false);
  });

  it("returns the settings as the steps alone do, also with a widget that only the other app has, and logs nothing", () => {
    const text = theirSettings((config) => {
      const counter = {
        ...present(config.widgets.find((w) => w.wmId === 90)),
        wmId: 91,
        wmType: "counter",
        wmTitle: "Counter",
        entries: undefined,
        formattableText: "{deaths}",
        variables: [],
      };
      config.widgets.push(counter);
      Object.assign(config, { enableAlphas: true, alphas: ["beta-coe"] });
    });
    const saved: Config = JSON.parse(text);
    const alone = actual.upgradeConfig({
      ...JSON.parse(text),
      configVersion: 35,
    });

    expect(saved.configVersion).toBe(37);
    expect(convertSettings(text, settingsOf(saved).wmId)).toEqual(alone);
    expect(Host.sendEvent).not.toHaveBeenCalled();
  });

  it.each([
    ["th", "en"],
    ["ko", "ko"],
  ])("turns the language %s into %s", (language, expected) => {
    const text = theirSettings((config) => {
      config.language = language;
    });
    expect(convertSettings(text, 1).language).toBe(expected);
  });

  it("repairs a stash search without its searches, so the settings reach main after Save", () => {
    const text = theirSettings((config) => {
      const vendor = present(config.widgets.find((w) => w.wmId === 90));
      delete vendor.entries;
    });
    const config = convertSettings(text, 1);
    const vendor = config.widgets.find((w) => w.wmTitle === "Vendor");
    expect((vendor as StashSearchWidget).entries).toEqual([]);
    // The file of Kalandra has no such part, so main needs no copy of it
    expect(
      vi.mocked(Host.sendEvent).mock.calls.map(([event]) => event.name),
    ).toEqual(["CLIENT->MAIN::log-entry"]);
  });

  it("gives the Settings window its id, and its old one to the widget that had it", () => {
    const config = convertSettings(theirSettings(), 90);

    expect(settingsOf(config).wmId).toBe(90);
    expect(new Set(widgetIds(config)).size).toBe(config.widgets.length);
    expect(config.widgets.find((w) => w.wmTitle === "Vendor")?.wmId).not.toBe(
      90,
    );
  });

  it.each(['{"widgets":[]}', '{"configVersion":37}'])(
    "throws for %s, which is no config",
    (text) => {
      expect(() => convertSettings(text, 1)).toThrow("no config version");
    },
  );
});

describe("useSettingsImport", () => {
  it("shows the import only when there are settings to import", async () => {
    const { state, look } = useSettingsImport();
    vi.mocked(Host.hasImportSource).mockResolvedValueOnce(false);
    await look();
    expect(state.value).toBe("none");

    vi.mocked(Host.hasImportSource).mockResolvedValueOnce(true);
    await look();
    expect(state.value).toBe("found");
  });

  it("puts the settings into the open copy, and uses them only after Save", async () => {
    vi.mocked(Host.importSettings).mockResolvedValueOnce(theirSettings());
    const { state, load } = useSettingsImport();
    const { wmId } = settingsOf(actual.AppConfig());
    const look = { theme: "midnight", fontFamily: "exo2" } as const;
    Object.assign(actual.AppConfig(), look);
    await load();

    const titles = () => actual.AppConfig().widgets.map((w) => w.wmTitle);
    expect(state.value).toBe("loaded");
    expect(titles()).not.toContain("Vendor");
    const copy = present(settingsDraft.copy.value);
    expect(settingsOf(copy).wmId).toBe(wmId);
    expect(copy.autoSaveSettings).toBe(true);
    expect(copy.setupShown).toBe(true);
    expect(copy).toMatchObject(look);
    expect(settingsDraft.isImported.value).toBe(true);

    saveSettings(copy, () => {});
    expect(titles()).toContain("Vendor");
    const sent = vi.mocked(Host.sendEvent).mock.calls.map(([e]) => e.name);
    expect(sent).toContain("CLIENT->MAIN::save-config");
  });

  it("keeps the open copy and logs the reason when the import fails", async () => {
    vi.mocked(Host.importSettings).mockResolvedValueOnce("{}");
    const before = settingsDraft.copy.value;
    const { state, load } = useSettingsImport();
    await load();

    expect(state.value).toBe("failed");
    expect(settingsDraft.copy.value).toBe(before);
    expect(Host.sendEvent).toHaveBeenCalledWith({
      name: "CLIENT->MAIN::log-entry",
      payload: {
        level: "warn",
        message:
          "Cannot import the settings: the file has no config version or no widgets",
      },
    });
  });

  it("changes nothing when the window closed before the settings came", async () => {
    vi.mocked(Host.importSettings).mockResolvedValueOnce(theirSettings());
    const { load } = useSettingsImport();
    settingsDraft.close(actual.AppConfig());
    await load();
    expect(settingsDraft.copy.value).toBe(null);
  });
});
