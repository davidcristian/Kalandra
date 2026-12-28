import type { PriceCheckWidget } from "@/web/overlay/widgets";

/** Returns the price check's settings before the user changes one. */
export function priceCheckDefault(): PriceCheckWidget {
  return {
    wmId: 0,
    wmType: "price-check",
    wmTitle: "",
    wmWants: "hide",
    wmZorder: "exclusive",
    wmFlags: ["hide-on-blur", "menu::skip"],
    showRateLimitState: false,
    apiLatencySeconds: 2,
    collapseListings: "api",
    smartInitialSearch: true,
    lockedInitialSearch: true,
    activateStockFilter: false,
    builtinBrowser: false,
    browserLink: true,
    hotkey: "D",
    hotkeyHold: "Ctrl",
    hotkeyLocked: "Ctrl + Alt + D",
    showSeller: false,
    searchStatRange: 10,
    showCursor: true,
    defaultAllSelected: false,
    itemHoverTooltip: "keybind",
    alwaysShowTier: false,
    coreCurrency: "exalted",
    currencyVolume: "both",
    defaultCurrency: null,
    listingType: "securable",
    showItemCheck: false,
    initialDelay: 48,
    suggestedPrice: true,
    expeditionPrices: false,
    savedAugments: {},
  };
}
