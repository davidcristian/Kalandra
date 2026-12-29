/** A short text at the right edge of the overlay. */
export interface ScreenNote {
  /** The key of its text. */
  text:
    | "screen_reading.press_stash"
    | "screen_reading.press_remnant"
    | "screen_reading.no_tab"
    | "screen_reading.no_panel"
    | "screen_reading.nothing_found"
    | "screen_reading.failed"
    | "screen_reading.administrator"
    | "appraiser.blocked"
    | "appraiser.tab_differs"
    | "appraiser.tab_outdated";
  error?: string;
  /** The name of the user's stash tab. */
  tab?: string;
}
