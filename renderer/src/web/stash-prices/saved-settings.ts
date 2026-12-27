import type { GridCorrection } from "./stash-grid";

/** Adds the settings of version 46 to each stash prices widget of a saved config, with that version's defaults. */
export function addDetectionSettings(
  widgets: Array<Record<string, unknown>>,
): void {
  for (const widget of widgets) {
    if (widget.wmType !== "stash-prices") continue;
    widget.captureEnabled ??= true;
    widget.toggleKey ??= null;
    widget.gridCorrection ??= { unit: "px", left: 0, top: 0, cell: 0 };
  }
}

/** Adds the settings of version 47 to each stash prices widget of a saved config, with that version's defaults. */
export function addHighlightSettings(
  widgets: Array<Record<string, unknown>>,
): void {
  for (const widget of widgets) {
    if (widget.wmType !== "stash-prices") continue;
    widget.highlightValuable ??= true;
    widget.highlightTrash ??= true;
    widget.trashThreshold ??= { amount: 1, currency: "chaos" };
    widget.alignmentView ??= false;
  }
}

/** Adds the settings of version 64 to each stash prices widget of a saved config, with that version's defaults. */
export function addTabPlace(widgets: Array<Record<string, unknown>>): void {
  for (const widget of widgets) {
    if (widget.wmType !== "stash-prices") continue;
    widget.folderTab ??= true;
    widget.controllerLayout ??= false;
  }
}

/** Takes the tab out of a folder, the default of version 65, where stash prices are off and nobody placed the grid. */
export function resetUnusedFolder(
  widgets: Array<Record<string, unknown>>,
): void {
  for (const widget of widgets) {
    if (widget.wmType !== "stash-prices" || widget.enabled) continue;
    const { left, top, cell } = widget.gridCorrection as GridCorrection;
    if (!left && !top && !cell) widget.folderTab = false;
  }
}

/** Adds the setting of version 50 to each stash prices widget of a saved config, with that version's default. */
export function addQuadTab(widgets: Array<Record<string, unknown>>): void {
  for (const widget of widgets) {
    if (widget.wmType === "stash-prices") widget.quadTab ??= false;
  }
}

/** Adds the setting of version 73 to each stash prices widget of a saved config: the slots of its kind of tab. */
export function addMaxItems(widgets: Array<Record<string, unknown>>): void {
  for (const widget of widgets) {
    if (widget.wmType !== "stash-prices") continue;
    widget.maxItems ??= widget.quadTab ? 576 : 144;
  }
}
