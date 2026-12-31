import type { Config } from "./Config";
import type { Widget } from "./overlay/widgets";
import { libraryDefaultWithModOptions } from "./library/saved-mod-options";
import { delveGridDefault, mapCheckDefault } from "./removed-widgets";

// The first version whose saved config has each single instance widget. The step of that
// version adds the widget to an older config. Before version 7 the item check was the map check.
const SAVED_SINCE = new Map<string, number>([
  ["menu", 0],
  ["price-check", 0],
  ["item-check", 7],
  ["settings", 10],
  ["item-search", 12],
  ["experience-tracker", 29],
  ["library", 30],
  ["stash-prices", 45],
  ["appraiser", 77],
]);

/** Returns the default of a widget for a config of this version: the < 33 step sets the modOpts of the library profile, which the current default lacks. */
export function savedDefault(widget: Widget, configVersion: number): Widget {
  if (widget.wmType === "library" && configVersion < 33) {
    return libraryDefaultWithModOptions();
  }
  return widget;
}

/** Returns the widgets that `defaultConfig()` no longer has and a step reads: the map check below version 7, and the Delve grid, which the < 3 step adds, below 16. */
function removedWidgets(configVersion: number): Widget[] {
  if (configVersion < 3) return [mapCheckDefault()];
  if (configVersion < 7) return [mapCheckDefault(), delveGridDefault()];
  return configVersion < 16 ? [delveGridDefault()] : [];
}

/** Adds each single instance widget that a config of its version has and this one lacks, and logs their types. */
export function addMissingWidgets(
  config: Pick<Config, "configVersion" | "widgets">,
  defaults: Widget[],
): void {
  const added: string[] = [];
  const current = defaults.filter(
    ({ wmType }) =>
      config.configVersion >= (SAVED_SINCE.get(wmType) ?? Infinity),
  );
  for (const widget of [...current, ...removedWidgets(config.configVersion)]) {
    if (config.widgets.some((w) => w.wmType === widget.wmType)) continue;

    const wmId = Math.max(0, ...config.widgets.map((w) => w.wmId)) + 1;
    config.widgets.push({
      ...savedDefault(widget, config.configVersion),
      wmId,
    });
    added.push(widget.wmType);
  }
  if (added.length) {
    console.warn(
      "[config] Added the default widgets that the saved config lacks:",
      added.join(", "),
    );
  }
}

/** Appends `widget` with the next free wmId to a saved config without a widget of its type, as the step of a new single widget does. */
export function addNewWidget(
  config: { widgets: Array<Record<string, unknown>> },
  widget: Widget,
): void {
  if (config.widgets.some((w) => w.wmType === widget.wmType)) return;
  const wmId = Math.max(0, ...config.widgets.map((w) => Number(w.wmId))) + 1;
  config.widgets.push({ ...widget, wmId });
}
