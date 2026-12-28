/** The text of the widget's panel. */

import type { PricerState, PricerStatus } from "./pricer-state";
import type { StashListing } from "./stash-listings";
import type { ReaderState, ReaderStatus } from "./stash-reader";

// A run that waits for its next search or has nothing left has no status line, only the progress
const STATUS_TEXT: Partial<Record<PricerStatus, string>> = {
  "no-league": "appraiser.pricing_no_league",
  "no-prices": "appraiser.pricing_no_prices",
  "reading": "appraiser.pricing_reading",
  "price-check-open": "appraiser.pricing_price_check_open",
  "busy": "appraiser.pricing_busy",
  "budget-reached": "appraiser.pricing_budget_reached",
  "rate-limited": "appraiser.pricing_rate_limited",
  "pricing": "appraiser.pricing_item",
  "error": "appraiser.pricing_error",
};

/** The text of each status of the reader. */
export const READER_TEXT: Record<ReaderStatus, string> = {
  "off": "appraiser.status_off",
  "no-account": "appraiser.status_no_account",
  "no-league": "appraiser.status_no_league",
  "price-check-open": "appraiser.status_price_check_open",
  "busy": "appraiser.status_busy",
  "budget-reached": "appraiser.status_budget_reached",
  "rate-limited": "appraiser.status_rate_limited",
  "checking": "appraiser.status_checking",
  "waiting": "appraiser.status_waiting",
  "error": "appraiser.status_error",
};

export type Translate = (
  key: string,
  values: Record<string, unknown>,
) => string;

/** Returns the name of each listing by its id: the item's name, or its type line for an item without one. */
export function listingNames(
  listings: readonly StashListing[],
): Map<string, string> {
  return new Map(
    listings.map((listing) => [listing.id, listing.name || listing.typeLine]),
  );
}

/** The most tab names in the line about an empty tab, since an account can have hundreds. */
const MAX_TABS = 5;

/** Returns the line that says why a check of the tab found no item, or null. */
export function emptyTabText(
  state: Pick<ReaderState, "status" | "listings" | "tabs">,
  {
    tab,
    league,
    account,
    isPriced,
  }: { tab: string; league: string; account: string; isPriced: boolean },
  t: Translate,
): string | null {
  if (state.status !== "waiting" || state.listings.length > 0) return null;
  if (isPriced) return t("appraiser.priced_tab", { tab });
  if (state.tabs.length > 0) {
    const tabs = state.tabs.slice(0, MAX_TABS).map((name) => `"${name}"`);
    if (state.tabs.length > MAX_TABS) tabs.push("...");
    return t("appraiser.no_items_in_tab", {
      tab,
      tabs: tabs.join(", "),
    });
  }
  return account.includes("#")
    ? t("appraiser.no_items", { account, league })
    : t("appraiser.no_account_number", {});
}

/** Returns the progress line: the items priced so far, and the seconds to the next search when one is set. */
export function progressText(
  state: Pick<PricerState, "counts" | "nextSearchAt">,
  now: number,
  t: Translate,
): string {
  const { done, listings: total } = state.counts;
  if (state.nextSearchAt === null) {
    return t("appraiser.priced", { done, total });
  }
  const seconds = Math.max(0, Math.ceil((state.nextSearchAt - now) / 1000));
  return t("appraiser.priced_next", { done, total, seconds });
}

/** Returns the line that says why pricing waits or which item it prices, or null when the status has no line. */
export function pricingStatusText(
  state: Pick<PricerState, "status" | "error" | "pricing">,
  names: ReadonlyMap<string, string>,
  t: Translate,
): string | null {
  const key = STATUS_TEXT[state.status];
  if (!key) return null;
  return t(key, {
    error: state.error ?? "",
    name: names.get(state.pricing ?? "") ?? "",
  });
}
