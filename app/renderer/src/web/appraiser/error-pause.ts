/** How long the appraiser waits after a trade request failed. */

import { TradeResponseError } from "@/web/price-check/trade/trade-response";
import { clampInterval, type ReaderSettings } from "./reader-settings";

/** The wait after the first short error, which doubles with each further one. */
const FIRST_MS = 60_000;

/**
 * Returns whether the request can work again soon: the trade site failed, or the request ended without an answer, which
 * main answers with a 502. An error that names a limit, a block or a wrong request stays for longer.
 */
const isShort = (error: unknown) =>
  error instanceof TradeResponseError && error.status >= 500;

/** Creates the wait after errors: a minute or more after a short one, and at most the interval of the settings. */
export function createErrorPause() {
  let until = 0;
  let errors = 0;

  return {
    start(error: unknown, { intervalMinutes }: ReaderSettings) {
      const interval = clampInterval(intervalMinutes) * 60_000;
      const wait = isShort(error) ? FIRST_MS * 2 ** errors : interval;
      errors += 1;
      until = Date.now() + Math.min(wait, interval);
    },
    /** Returns the milliseconds until the next request may go. */
    left: () => Math.max(0, until - Date.now()),
    /** Ends the wait. Call it after a request that worked. */
    clear() {
      until = 0;
      errors = 0;
    },
  };
}
