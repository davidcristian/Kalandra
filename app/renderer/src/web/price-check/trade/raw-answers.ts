/** Remembers what the trade site sent for each search and each row of the price check, for as long as the window uses it. */

import type { FetchResult } from "./fetch-result";
import type { PricingResult } from "./pathofexile-trade";

const receivedAt = new WeakMap<object, number>();
const listings = new WeakMap<PricingResult, FetchResult>();

/** Stores that the site sent `answer` now, and returns it. */
export function received<T extends object>(answer: T): T {
  receivedAt.set(answer, Date.now());
  return answer;
}

/** Returns when the site sent `answer`, in milliseconds since 1970, or undefined for anything else. */
export function whenReceived(answer: object): number | undefined {
  return receivedAt.get(answer);
}

/** Stores the listing that a row was made from, and returns the row. */
export function madeFrom(listing: FetchResult, row: PricingResult) {
  listings.set(row, listing);
  return row;
}

/** Returns the listing that a row of `requestResults()` was made from. */
export function rawListing(row: PricingResult): FetchResult | undefined {
  return listings.get(row);
}
