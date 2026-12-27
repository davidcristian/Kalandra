import { computed, type WritableComputedRef } from "vue";
import type { Config } from "@/web/Config";
import type { Anchor, PriceCheckWidget, Widget } from "../overlay/widgets";
import {
  disableWidget,
  enableWidget,
  findWidget,
  requireWidget,
} from "../settings/utils";
import {
  DEFAULT_THRESHOLD_AMOUNT,
  type TrashThreshold,
} from "./highlight-marks";
import {
  DEFAULT_INTERVAL_MINUTES,
  DEFAULT_SEARCH_BUDGET,
} from "./reader-settings";
import type { GridCorrection } from "./stash-grid";

export const DEFAULT_TAB_NAME = "kalandra";

export interface StashPricesWidget extends Widget {
  anchor: Anchor;
  enabled: boolean;
  tabName: string;
  /** Whether the tab is a quad one, for the grid until the capture or the listings show it. */
  quadTab: boolean;
  /** Whether the tab is in a folder, and whether the game shows its controller layout, until the capture shows it. */
  folderTab: boolean;
  controllerLayout: boolean;
  intervalMinutes: number;
  searchBudget: number;
  /** Whether the hotkey also reads the game window on Windows, to see where the tab's grid is. */
  captureEnabled: boolean;
  gridCorrection: GridCorrection;
  /** Whether an item at or above the trash threshold gets a highlight with its price over the open tab. */
  highlightValuable: boolean;
  /** Whether an item below the trash threshold gets a highlight with a trash icon. */
  highlightTrash: boolean;
  trashThreshold: TrashThreshold;
  /** Whether the overlay draws every cell of the grid, to show where Kalandra places it. */
  alignmentView: boolean;
}

/** The largest grid correction, in pixels or in percent. */
export const CORRECTION_LIMIT = 1000;

/** Returns the widget's config in a new config: off, and left out of the main button bar until it is turned on. */
export function stashPricesDefault(): StashPricesWidget {
  return {
    wmId: 0,
    wmType: "stash-prices",
    wmTitle: "{icon=fa-tags}",
    wmWants: "hide",
    wmZorder: null,
    wmFlags: ["invisible-on-blur", "menu::skip"],
    anchor: { pos: "tl", x: 5, y: 12 },
    enabled: false,
    tabName: DEFAULT_TAB_NAME,
    quadTab: false,
    folderTab: false,
    controllerLayout: false,
    intervalMinutes: DEFAULT_INTERVAL_MINUTES,
    searchBudget: DEFAULT_SEARCH_BUDGET,
    captureEnabled: true,
    gridCorrection: { unit: "px", left: 0, top: 0, cell: 0 },
    highlightValuable: true,
    highlightTrash: true,
    trashThreshold: { amount: DEFAULT_THRESHOLD_AMOUNT, currency: "chaos" },
    alignmentView: false,
  };
}

/** Returns a grid correction the settings keep: a number from -1000 to 1000, or 0. */
export function clampCorrection(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-CORRECTION_LIMIT, Math.min(CORRECTION_LIMIT, value));
}

/** Turns the reading on or off; the widget has a button in the main button bar only while it is on. */
export function setStashPricesEnabled(
  widget: StashPricesWidget,
  enabled: boolean,
): void {
  widget.enabled = enabled;
  if (enabled) {
    enableWidget(widget);
  } else {
    disableWidget(widget);
  }
}

/** Returns the estimated value setting of the price check, which turns stash prices off with it, since stash prices uses it. */
export function suggestedPriceModel(
  config: () => Config,
): WritableComputedRef<boolean> {
  const priceCheck = () =>
    requireWidget<PriceCheckWidget>("price-check", config());
  return computed({
    get: () => priceCheck().suggestedPrice,
    set: (value: boolean) => {
      priceCheck().suggestedPrice = value;
      const stashPrices = findWidget<StashPricesWidget>(
        "stash-prices",
        config(),
      );
      if (!value && stashPrices) setStashPricesEnabled(stashPrices, false);
    },
  });
}
