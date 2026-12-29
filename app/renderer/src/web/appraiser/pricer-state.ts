/** The state of the stash pricer, and the rules for when it may send a search. */

import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import {
  clampBudget,
  clampInterval,
  type ReaderSettings,
  SEARCH_WINDOW_HOURS,
} from "./reader-settings";
import type { StashListing } from "./stash-listings";
import {
  hasQueue,
  type PauseReason,
  longSearchCount,
  waitTime,
} from "./stash-requests";

export type PricerStatus =
  | "off"
  | "no-league"
  | "no-prices"
  | "reading"
  | PauseReason
  | "budget-reached"
  | "pricing"
  | "waiting"
  | "done"
  | "error";

export interface PriceCounts {
  listings: number;
  /** Listings with a price, with too few listings to price them, or whose item cannot be read. */
  done: number;
  priced: number;
  tooFew: number;
  cannotRead: number;
  failed: number;
}

export interface PricerState {
  status: PricerStatus;
  error: string | null;
  /** The price of each listing in the tab, by listing id. */
  prices: ReadonlyMap<string, ListingPrice>;
  counts: PriceCounts;
  /** The id of the listing that a search prices now, or null. */
  pricing: string | null;
  nextSearchAt: number | null;
}

/** What the pricer reads from the app, each time it needs the value. */
export interface PricerSources {
  settings: () => ReaderSettings;
  listings: () => readonly StashListing[];
  leagueId: () => string | undefined;
  accountName: () => string;
  priceCheckShown: () => boolean;
  readerChecking: () => boolean;
  /** Returns whether the prices of the user's account on the website count. */
  usesSavedPrices: () => boolean;
}

/** Returns the searches the reader may need in the 6 hours of the budget, one per interval, which pricing leaves for it. */
export function readerReserve(settings: ReaderSettings): number {
  return Math.ceil(
    (SEARCH_WINDOW_HOURS * 60) / clampInterval(settings.intervalMinutes),
  );
}

export function countPrices(
  prices: ReadonlyMap<string, ListingPrice>,
): PriceCounts {
  const counts = {
    listings: prices.size,
    done: 0,
    priced: 0,
    tooFew: 0,
    cannotRead: 0,
    failed: 0,
  };
  for (const price of prices.values()) {
    if (price.status === "priced") counts.priced++;
    else if (price.status === "too-few") counts.tooFew++;
    else if (price.status === "cannot-read") counts.cannotRead++;
    else if (price.status === "failed") counts.failed++;
  }
  counts.done = counts.priced + counts.tooFew + counts.cannotRead;
  return counts;
}

/**
 * Returns why a pricing search must wait now, or null when it may go: the price check is shown, the reader checks
 * the tab, a request waits in the limiters, the 6 hour count reached the budget less the reader's searches, or a
 * search or fetch would wait in the limiters.
 */
export function searchPause(
  settings: ReaderSettings,
  priceCheckShown: boolean,
  readerChecking: boolean,
): PricerStatus | null {
  if (priceCheckShown) return "price-check-open";
  if (readerChecking) return "reading";
  if (hasQueue(RATE_LIMIT_RULES.SEARCH) || hasQueue(RATE_LIMIT_RULES.FETCH)) {
    return "busy";
  }
  const budget = clampBudget(settings.searchBudget) - readerReserve(settings);
  if ((longSearchCount() ?? 0) >= budget) return "budget-reached";
  if (
    waitTime(RATE_LIMIT_RULES.SEARCH) > 0 ||
    waitTime(RATE_LIMIT_RULES.FETCH) > 0
  ) {
    return "rate-limited";
  }
  return null;
}
