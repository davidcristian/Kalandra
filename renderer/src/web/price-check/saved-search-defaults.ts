type SavedWidget = Record<string, unknown>;

/** Gives each saved price check widget the defaults of version 70, in place of the two settings that kept the last choice. */
export function addSearchDefaults(widgets: SavedWidget[]): void {
  for (const widget of widgets) {
    if (widget.wmType !== "price-check") continue;
    // Settings from Exiled Exchange 2 already have both
    widget.defaultCurrency ??= null;
    widget.listingType ??= "securable";
    delete widget.rememberCurrency;
    delete widget.rememberListingType;
  }
}
