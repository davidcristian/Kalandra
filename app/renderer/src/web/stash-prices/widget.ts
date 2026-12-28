import type { Anchor, Widget } from "../overlay/widgets";
import {
  DEFAULT_THRESHOLD_AMOUNT,
  type TrashThreshold,
} from "./highlight-marks";
import type { GridCorrection } from "./stash-grid";

export interface StashPricesWidget extends Widget {
  anchor: Anchor;
  enabled: boolean;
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

/** Returns the settings in a new config: off. Their widget draws nothing, so the main button bar leaves it out. */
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
