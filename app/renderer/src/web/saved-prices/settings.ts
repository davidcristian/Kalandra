/** Adds the settings of version 80 to a saved config: the prices of the account are not used until the user turns them on. */
export function addSavedPrices(widgets: Array<Record<string, unknown>>): void {
  for (const widget of widgets) {
    if (widget.wmType !== "price-check") continue;
    widget.savedPrices ??= false;
    widget.savedPriceHours ??= 6;
  }
}
