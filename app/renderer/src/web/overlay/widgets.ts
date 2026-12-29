import type { SavedAugments } from "@/parser/settings";
import type { DefaultListingType } from "../price-check/search-defaults";

export interface Widget {
  wmId: number;
  wmType: string;
  wmTitle: string;
  wmWants: "show" | "hide";
  wmZorder: number | "exclusive" | null;
  wmFlags: Array<WellKnownFlag | string>;
}

interface SingleWidgetSpec {
  type: string;
  instances: "single";
  trNameKey?: string;
  initInstance: () => Widget;
}

interface MultiWidgetSpec {
  type: string;
  instances: "multi";
  trNameKey?: string;
  defaultInstances?: () => Widget[];
}

export type WidgetSpec = SingleWidgetSpec | MultiWidgetSpec;

export type WellKnownFlag =
  | "uninitialized"
  | "menu::skip"
  | "has-browser"
  | "invisible-on-blur"
  | "hide-on-blur"
  | "hide-on-focus"
  | "ignore-ui-visibility";

export interface Anchor {
  pos: string;
  x: number;
  y: number;
}

export interface WidgetMenu extends Widget {
  anchor: Anchor;
  alwaysShow: boolean;
}

export interface PriceCheckWidget extends Widget {
  hotkey: string | null;
  hotkeyHold: string;
  hotkeyLocked: string | null;
  showSeller: false | "account" | "ign";
  searchStatRange: number;
  showRateLimitState: boolean;
  apiLatencySeconds: number;
  collapseListings: "api" | "app";
  smartInitialSearch: boolean;
  lockedInitialSearch: boolean;
  activateStockFilter: boolean;
  showCursor: boolean;
  builtinBrowser: boolean;
  /** Whether the user's searches go through the browser extension, with the browser's sign-in to the trade site. */
  browserLink: boolean;
  defaultAllSelected: boolean;
  itemHoverTooltip: "off" | "keybind" | "always";
  alwaysShowTier: boolean;
  coreCurrency: "exalted" | "chaos";
  currencyVolume: "none" | "value" | "item" | "both";
  /** The buyout currency that a price check starts with, or null for any. */
  defaultCurrency: string | null;
  listingType: DefaultListingType;
  /** Whether the price check has buttons that open the item on other sites. Exiled Exchange 2 has it by this name. */
  showItemCheck: boolean;
  initialDelay: number;
  suggestedPrice: boolean;
  /** Whether Kalandra reads the game window at a key press to price the rewards of an Expedition Remnant. */
  expeditionPrices: boolean;
  /** Whether an item that is priced without a click takes a price that the user's account has on the website. */
  savedPrices: boolean;
  /** How old such a price can be. */
  savedPriceHours: number;
  savedAugments: SavedAugments;
}

export interface StopwatchWidget extends Widget {
  anchor: Anchor;
  toggleKey: string | null;
  resetKey: string | null;
  /** The controller buttons of the two hotkeys, by their numbers in the Gamepad API. */
  toggleButtons?: number[];
  resetButtons?: number[];
}

export interface ImageStripWidget extends Widget {
  anchor: Anchor;
  images: Array<{
    id: number;
    url: string;
  }>;
}

export interface NotepadWidget extends Widget {
  anchor: Anchor;
  notepadBody: string;
  notepadSize: 0 | 1 | 2;
}
