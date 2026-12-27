/** The text of the pricer's status, shared by the widget's pricing block and the progress bar over the stash. */

import type { PricerState, PricerStatus } from "./pricer-state";
import type { StashListing } from "./stash-listings";
import type { ReaderState, ReaderStatus } from "./stash-reader";

// A run that waits for its next search or has nothing left has no status line, only the progress
const STATUS_TEXT: Partial<Record<PricerStatus, string>> = {
  "no-league": "stash_prices.pricing_no_league",
  "no-prices": "stash_prices.pricing_no_prices",
  "reading": "stash_prices.pricing_reading",
  "price-check-open": "stash_prices.pricing_price_check_open",
  "busy": "stash_prices.pricing_busy",
  "budget-reached": "stash_prices.pricing_budget_reached",
  "rate-limited": "stash_prices.pricing_rate_limited",
  "pricing": "stash_prices.pricing_item",
  "error": "stash_prices.pricing_error",
};

/** The text of each status of the reader. */
export const READER_TEXT: Record<ReaderStatus, string> = {
  "off": "stash_prices.status_off",
  "no-account": "stash_prices.status_no_account",
  "no-league": "stash_prices.status_no_league",
  "price-check-open": "stash_prices.status_price_check_open",
  "busy": "stash_prices.status_busy",
  "budget-reached": "stash_prices.status_budget_reached",
  "rate-limited": "stash_prices.status_rate_limited",
  "checking": "stash_prices.status_checking",
  "waiting": "stash_prices.status_waiting",
  "error": "stash_prices.status_error",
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
  if (isPriced) return t("stash_prices.priced_tab", { tab });
  if (state.tabs.length > 0) {
    const tabs = state.tabs.slice(0, MAX_TABS).map((name) => `"${name}"`);
    if (state.tabs.length > MAX_TABS) tabs.push("...");
    return t("stash_prices.no_items_in_tab", { tab, tabs: tabs.join(", ") });
  }
  return account.includes("#")
    ? t("stash_prices.no_items", { account, league })
    : t("stash_prices.no_account_number", {});
}

/** Returns the progress line: the items priced so far, and the seconds to the next search when one is set. */
export function progressText(
  state: Pick<PricerState, "counts" | "nextSearchAt">,
  now: number,
  t: Translate,
): string {
  const { done, listings: total } = state.counts;
  if (state.nextSearchAt === null) {
    return t("stash_prices.priced", { done, total });
  }
  const seconds = Math.max(0, Math.ceil((state.nextSearchAt - now) / 1000));
  return t("stash_prices.priced_next", { done, total, seconds });
}

/** Returns the line that says why the searches of the clicked items wait, or null. */
export function holdText(reason: string | null, t: Translate): string | null {
  const key =
    reason === "price-check-open" ||
    reason === "busy" ||
    reason === "rate-limited"
      ? STATUS_TEXT[reason]
      : undefined;
  return key ? t(key, {}) : null;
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
