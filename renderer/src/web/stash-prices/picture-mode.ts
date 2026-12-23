import { AppConfig } from "@/web/Config";
import { canCapture } from "@/web/screen-reading/can-capture";
import { requireWidget } from "@/web/settings/utils";
import type { StashPricesWidget } from "./widget";

/** Returns whether the stash prices take the items from the hotkey's picture, and price each one the user clicks. */
export function usesPicture(): boolean {
  return (
    AppConfig().alternativePricing &&
    requireWidget<StashPricesWidget>("stash-prices", AppConfig())
      .captureEnabled &&
    canCapture()
  );
}

/** Returns the settings of the reader and the pricer of the listings, which are off while the picture has the items. */
export function listingSettings(): StashPricesWidget {
  const widget = requireWidget<StashPricesWidget>("stash-prices", AppConfig());
  return { ...widget, enabled: widget.enabled && !usesPicture() };
}
