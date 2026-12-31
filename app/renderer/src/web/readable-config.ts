/** Repairs the values of a saved config that would end the start of the page, where no message is seen yet. */

import { Host } from "./background/IPC";
import type { Config } from "./Config";
import { readableWidgets } from "./readable-widgets";
import {
  fillParts,
  isObject,
  removeNonLists,
  RepairLog,
  type Saved,
} from "./saved-parts";

/** The languages that the app has data for. */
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

function isKnownLanguage(language: unknown, configVersion: number): boolean {
  // The < 12 step renames it to cmn-Hant
  if (language === "zh_TW" && configVersion < 12) return true;
  return typeof language === "string" && LANGUAGES.has(language);
}

/** Returns the title of the game window without the spaces around it, or `fallback`: main finds a window only by its exact title. */
export function gameWindowTitle(title: unknown, fallback: string): string {
  const trimmed = typeof title === "string" ? title.trim() : "";
  return trimmed === "" ? fallback : trimmed;
}

/**
 * Repairs the values of a parsed config that would end the start before the overlay is shown, or keep the settings from
 * main. Each gets a value that the page can use, and the rest stays as the user saved it. The version is a number.
 * Returns whether it replaced or left out anything, which main's log then names.
 */
export function repairConfig(config: object, defaults: Config): boolean {
  const saved = config as Saved;
  const log = new RepairLog();
  const configVersion = Number(saved.configVersion);
  if (
    saved.language !== undefined &&
    !isKnownLanguage(saved.language, configVersion)
  ) {
    saved.language = "en";
    log.replaced("language");
  }
  // The < 54 step reads the length of this list, which only versions 52 and 53 have
  if (isObject(saved.screenReading)) {
    removeNonLists(saved.screenReading, log, ["controllerButtons"]);
  }
  const { language, accountName, screenReading, controller } = defaults;
  fillParts(
    saved,
    { language, commands: [], accountName, screenReading, controller },
    configVersion,
    log,
  );
  if (isObject(saved.controller) && isObject(saved.controller.bindings)) {
    removeNonLists(saved.controller.bindings, log);
  }
  if (Array.isArray(saved.widgets)) {
    saved.widgets = readableWidgets(
      saved.widgets,
      defaults.widgets,
      configVersion,
      log,
    );
  }
  if (saved.windowTitle !== undefined) {
    if (typeof saved.windowTitle !== "string") log.replaced("windowTitle");
    saved.windowTitle = gameWindowTitle(
      saved.windowTitle,
      defaults.windowTitle,
    );
  }
  return log.isRepaired;
}

/**
 * Returns the config of a saved text. main sends only a JSON object with a number as its version and a list of widgets,
 * and moves any other file aside. A file that someone edited, or copied from Exiled Exchange 2, can still lack a part
 * or have one of another form, which `repairConfig()` replaces. Before the next save writes the result, main copies the
 * file, since it gets the event first.
 */
export function readableConfig(contents: string, defaults: Config): Config {
  const config: Config = JSON.parse(contents);
  if (repairConfig(config, defaults)) {
    Host.sendEvent({
      name: "CLIENT->MAIN::config-repaired",
      payload: undefined,
    });
  }
  return config;
}
