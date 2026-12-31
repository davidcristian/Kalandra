/** What the guided setup changes of the appraiser. */

import type { Config } from "@/web/Config";
import { overlayPrices } from "@/web/screen-reading/price-overlay";
import { appraiserWidget } from "./settings";

/** Keeps the appraiser off until the user starts it, since its searches count for their account. */
export function holdTab(config: Config): void {
  appraiserWidget(config).enabled = false;
}

export function startTab(config: Config): void {
  appraiserWidget(config).enabled = true;
}

/** Returns whether the appraiser prices the user's tab, as far as the settings say. */
export function isTabStarted(config: Config): boolean {
  const { enabled, tabName } = appraiserWidget(config);
  return enabled && tabName !== "" && overlayPrices(config).stash;
}
