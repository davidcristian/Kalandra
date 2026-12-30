/** Spreads the searches of the pricer over the time, so that they stay under the setting and leave some for the user. */

import { tradeLimits } from "@/web/price-check/trade/trade-route";
import { clampPace, type ReaderSettings } from "./reader-settings";

/** The time of the setting, which is also one of the trade site's windows. */
const WINDOW_SECONDS = 5 * 60;
/** The most seconds that `common.ts` adds to a window of the site. */
const MOST_EXTRA_SECONDS = 10;
/** What the site allows in it without a sign-in, until an answer says how many it allows. */
const ALLOWED_AT_FIRST = 30;
/** How many of the site's searches stay free for the user's own price checks. */
const KEPT_FOR_USER = 10;

/** Returns the milliseconds until the next search may start, which is 0 or less when it may now. */
export function paceWait(
  { searchPace }: ReaderSettings,
  lastSearchAt: number,
): number {
  const [limiter] = [...tradeLimits("SEARCH")]
    .filter(
      ({ window }) =>
        window >= WINDOW_SECONDS &&
        window <= WINDOW_SECONDS + MOST_EXTRA_SECONDS,
    )
    .sort((a, b) => a.max - b.max);
  const allowed = (limiter?.max ?? ALLOWED_AT_FIRST) - KEPT_FOR_USER;
  const most = Math.max(1, Math.min(clampPace(searchPace), allowed));
  const now = Date.now();
  const nextAt = lastSearchAt + (WINDOW_SECONDS * 1000) / most;
  const counted = (limiter?.stack ?? [])
    .map(({ releasedAt }) => releasedAt)
    .sort((a, b) => a - b);
  // The one whose end leaves fewer than `most`
  const freeAt = counted.at(-most) ?? now;
  return Math.max(nextAt, counted.length >= most ? freeAt : now) - now;
}
