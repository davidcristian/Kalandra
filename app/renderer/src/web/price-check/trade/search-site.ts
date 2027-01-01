/** Where the searches go: the trade site of the app's language, or Path of Exile 2's own one while the user tries it. */

import { AppConfig, poeWebApi } from "@/web/Config";

const ENGLISH_HOST = "www.pathofexile.com";
/** Its API answers only a request with a sign-in there (seen on 2026-12-29). */
const NEW_HOST = "pathofexile2.com";

/** Returns whether the setting for the new site applies: it takes the place of the English site only. */
export function canUseNewSite(): boolean {
  return poeWebApi() === ENGLISH_HOST;
}

/** Returns whether the searches go to the new site. */
export function usesNewSite(): boolean {
  return AppConfig().newTradeSite && canUseNewSite();
}

/** Returns the host that gets the searches, and the start of their path. */
export function tradeApi(): { host: string; path: string } {
  return usesNewSite()
    ? { host: NEW_HOST, path: "/api/trade" }
    : { host: poeWebApi(), path: "/api/trade2" };
}
