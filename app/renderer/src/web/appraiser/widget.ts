import type { Anchor, Widget } from "@/web/overlay/widgets";
import {
  DEFAULT_INTERVAL_MINUTES,
  DEFAULT_SEARCH_BUDGET,
  DEFAULT_SEARCH_PACE,
  type ReaderSettings,
  TAB_SLOTS,
} from "./reader-settings";

export const WIDGET_TYPE = "appraiser";

export interface AppraiserWidget extends Widget, ReaderSettings {
  anchor: Anchor;
  /** What the tab is like, for the marks where no picture shows it. */
  quadTab: boolean;
  folderTab: boolean;
  controllerLayout: boolean;
}

/** Returns the widget's config in a new config. The appraiser is on, for a user who turns on the price overlay. */
export function appraiserDefault(): AppraiserWidget {
  return {
    wmId: 0,
    wmType: WIDGET_TYPE,
    wmTitle: "{icon=fa-tags}",
    wmWants: "hide",
    wmZorder: null,
    wmFlags: ["invisible-on-blur"],
    anchor: { pos: "tl", x: 5, y: 12 },
    enabled: true,
    tabName: "kalandra",
    intervalMinutes: DEFAULT_INTERVAL_MINUTES,
    searchPace: DEFAULT_SEARCH_PACE,
    searchBudget: DEFAULT_SEARCH_BUDGET,
    maxItems: TAB_SLOTS,
    quadTab: false,
    folderTab: false,
    controllerLayout: false,
  };
}
