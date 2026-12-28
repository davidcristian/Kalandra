/** What the searches of the Expedition gems take from the appraiser. */

import { AppConfig } from "@/web/Config";
import { overlayPrices } from "@/web/screen-reading/price-overlay";
import { readerReserve } from "./pricer-state";
import { clampBudget } from "./reader-settings";
import { appraiserWidget } from "./settings";
import { longSearchCount } from "./stash-requests";
import { isRunning, useStashReader } from "./use-stash-reader";

/** Returns whether the gems of a panel are searched without a click on each. */
export function areGemsRunning(): boolean {
  return overlayPrices(AppConfig()).expedition && isRunning();
}

/** Returns why no gem may be searched in the background now, or null, also while each needs a click. */
export function gemPause(): "reading" | "budget-reached" | null {
  if (!areGemsRunning()) return null;
  if (useStashReader().state.status === "checking") return "reading";
  const settings = appraiserWidget();
  const budget = clampBudget(settings.searchBudget) - readerReserve(settings);
  return (longSearchCount() ?? 0) >= budget ? "budget-reached" : null;
}
