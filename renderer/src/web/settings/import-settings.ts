/** Imports the settings of Exiled Exchange 2 into the copy that the Settings window edits. */

import { shallowRef } from "vue";
import { Host } from "@/web/background/IPC";
import { logToMain } from "@/web/background/log-to-main";
import {
  AppConfig,
  type Config,
  defaultConfig,
  upgradeConfig,
} from "@/web/Config";
import { addMissingWidgets } from "@/web/missing-widgets";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import { settingsDraft } from "./draft";
import { findWidget } from "./utils";

/** The last config version that means the same in both apps. Each has its own steps after it. */
const SHARED_VERSION = 35;

const LANGUAGES: ReadonlySet<string> = new Set<Config["language"]>([
  "en",
  "ru",
  "cmn-Hant",
  "ko",
  "ja",
  "de",
  "es",
  "pt",
  "fr",
]);

/** Returns the settings of Exiled Exchange 2 as a config of this version. `settingsId` is the id of the open Settings window. */
export function convertSettings(contents: string, settingsId: number): Config {
  const config: Config = JSON.parse(contents);
  if (
    typeof config.configVersion !== "number" ||
    !Array.isArray(config.widgets)
  ) {
    throw new Error("the file has no config version or no widgets");
  }
  config.configVersion = Math.min(config.configVersion, SHARED_VERSION);
  // Exiled Exchange 2 also has Thai
  if (config.language !== undefined && !LANGUAGES.has(config.language)) {
    config.language = "en";
  }
  addMissingWidgets(config, defaultConfig().widgets);
  const upgraded = upgradeConfig(config);

  // Its new configs lack the setting, which a later version of it removed
  const priceCheck = findWidget<PriceCheckWidget>("price-check", upgraded);
  if (priceCheck) priceCheck.rememberListingType ??= false;
  keepSettingsId(upgraded, settingsId);
  return upgraded;
}

// Save hides the window by its id, which can be the id of another widget in the imported settings
function keepSettingsId(config: Config, settingsId: number) {
  const settings = findWidget("settings", config);
  const other = config.widgets.find((widget) => widget.wmId === settingsId);
  if (!settings) return;
  if (other) other.wmId = settings.wmId;
  settings.wmId = settingsId;
}

export type ImportState = "none" | "found" | "loading" | "loaded" | "failed";

/** Returns the state of the import, and the functions that look for the settings and load them for Save. */
export function useSettingsImport() {
  const state = shallowRef<ImportState>("none");

  async function look() {
    try {
      if (await Host.hasImportSource()) state.value = "found";
    } catch (error) {
      logFailure(error);
    }
  }

  async function load() {
    if (state.value === "loading") return;
    state.value = "loading";
    try {
      const contents = await Host.importSettings();
      const settingsId = findWidget("settings", AppConfig())?.wmId ?? 0;
      const { autoSaveSettings } = AppConfig();
      const imported = convertSettings(contents, settingsId);
      settingsDraft.replace({ ...imported, autoSaveSettings });
      state.value = "loaded";
    } catch (error) {
      logFailure(error);
      state.value = "failed";
    }
  }

  return { state, look, load };
}

function logFailure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  logToMain("warn", `Cannot import the settings: ${message}`);
}
