/** Repairs the widgets of a saved config, of which one that lacks a part would end the start of the page. */

import type { Widget } from "./overlay/widgets";
import { savedDefault } from "./missing-widgets";
import { mapCheckDefault } from "./removed-widgets";
import {
  fillParts,
  isObject,
  removeNonLists,
  type RepairLog,
  type Saved,
} from "./saved-parts";

/** The parts of a widget without a default. The flag keeps it from being shown over the game at all times. */
const ANY_TYPE: Saved = { wmTitle: "", wmFlags: ["invisible-on-blur"] };

/** The parts of the types that have no default, or of which the default is only an example. */
const PARTS = new Map<unknown, Saved>([
  ["stash-search", { wmTitle: "", entries: [] }],
  ["timer", { anchor: { pos: "cc", x: 50, y: 50 } }],
  ["notepad", { anchor: { pos: "tl", x: 3, y: 18 } }],
  ["image-strip", { anchor: { pos: "tc", x: 50, y: 10 }, images: [] }],
  [
    "item-check",
    { maps: { profile: 1, showNewStats: false, selectedStats: [] } },
  ],
]);

/** Returns the parts that a widget of this type needs, from its default: the title, each list and each object, and the menu's place on top. */
function partsOf(type: unknown, defaults: Widget[], version: number): Saved {
  // A config below version 7 has a map check in place of the item check
  const known = [...defaults, mapCheckDefault()];
  const widget = known.find(({ wmType }) => wmType === type);
  const own = Object.entries(widget ? savedDefault(widget, version) : {});
  const needed = own.filter(
    ([key, value]: [string, unknown]) =>
      key === "wmTitle" ||
      (key === "wmZorder" && typeof value === "number") ||
      (typeof value === "object" && value !== null),
  );
  return { ...ANY_TYPE, ...Object.fromEntries(needed), ...PARTS.get(type) };
}

/** Far above every id that the app gives, and low enough that adding one still gives another number. */
const HIGHEST_ID = 1_000_000_000;

function isId(id: unknown): id is number {
  return Number.isInteger(id) && Number(id) >= 0 && Number(id) <= HIGHEST_ID;
}

/**
 * Gives each widget without a usable id the next free one. Of two with the same id, the first keeps it, since the
 * overlay shows and hides the first widget with an id.
 */
function repairIds(widgets: Saved[], log: RepairLog): void {
  const ids = new Set<number>();
  const without = widgets.filter(({ wmId }) => {
    if (!isId(wmId) || ids.has(wmId)) return true;
    ids.add(wmId);
    return false;
  });
  let lastId = Math.max(0, ...ids);
  for (const widget of without) {
    lastId += 1;
    widget.wmId = lastId;
    log.replaced("wmId", "the next free one");
  }
}

/** Returns the entries of a saved list of widgets that are objects, each with an id of its own and the parts that its type needs. */
export function readableWidgets(
  saved: unknown[],
  defaults: Widget[],
  configVersion: number,
  log: RepairLog,
): Saved[] {
  const widgets = saved.filter(isObject);
  if (widgets.length < saved.length) log.leftOut("widgets");
  repairIds(widgets, log);
  for (const widget of widgets) {
    const parts = partsOf(widget.wmType, defaults, configVersion);
    fillParts(widget, parts, configVersion, log);
    // The controller buttons of a stopwatch
    removeNonLists(widget, log, ["toggleButtons", "resetButtons"]);
  }
  return widgets;
}
