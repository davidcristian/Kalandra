/** The end of the page's address with which it shows only the Settings window, in a window of its own. */
export const SETTINGS_HASH = "#settings";
/** The same, with the page of the guided setup open. */
export const SETUP_HASH = "#setup";

/** The WebSocket path of that page. Main never makes it the last active client, so items still go to the overlay. */
export const SETTINGS_EVENTS = "/events?settings";

/** Returns whether the page with this end of its address shows only the Settings window. */
export function showsOnlySettings(hash: string): boolean {
  return hash === SETTINGS_HASH || hash === SETUP_HASH;
}
