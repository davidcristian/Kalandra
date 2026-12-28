/** The text of the progress bar over the stash. */

import type { PriceCounts } from "./price-counts";
import type { PauseReason } from "./search-hold";

const HOLD_TEXT: Record<PauseReason, string> = {
  "price-check-open": "stash_prices.pricing_price_check_open",
  "busy": "stash_prices.pricing_busy",
  "rate-limited": "stash_prices.pricing_rate_limited",
};

export type Translate = (
  key: string,
  values: Record<string, unknown>,
) => string;

/** Returns how many of the items have their result once there are any, and why the searches of the others wait. */
export function barText(
  { done, total }: PriceCounts,
  paused: PauseReason | null,
  t: Translate,
): string {
  return [
    ...(total > 0 ? [t("stash_prices.priced", { done, total })] : []),
    ...(paused ? [t(HOLD_TEXT[paused], {})] : []),
  ].join(" · ");
}
