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
    | "screen_reading.blocked"
    | "screen_reading.blocked_try_alternative";
  error?: string;
}
