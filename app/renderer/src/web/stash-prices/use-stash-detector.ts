import { createGlobalState } from "@vueuse/core";
import { watch } from "vue";
import { AppConfig } from "@/web/Config";
import { canCapture } from "@/web/screen-reading/can-capture";
import { overlayPrices } from "@/web/screen-reading/price-overlay";
import { useViewport } from "@/web/screen-reading/viewport";
import { requireWidget } from "@/web/settings/utils";
import { createStashDetector } from "./stash-detector";
import { usesPicture } from "./picture-mode";
import { useStashReader } from "./use-stash-reader";
import type { StashPricesWidget } from "./widget";

/** Returns the app's one state of the marks over the stash, which follows the widget, the listings and the window. */
export const useStashDetector = createGlobalState(() => {
  const reader = useStashReader();
  const viewport = useViewport();
  const widget = () =>
    requireWidget<StashPricesWidget>("stash-prices", AppConfig());
  const detector = createStashDetector({
    settings: () => ({
      ...widget(),
      enabled: overlayPrices(AppConfig()).stash,
    }),
    listings: () => reader.state.listings,
    hasUnread: () =>
      (reader.state.total ?? 0) > reader.state.read || reader.state.isCut,
    viewport: () => viewport.value,
    usesPicture,
    ritualOn: () => overlayPrices(AppConfig()).ritual && canCapture(),
  });
  watch(
    () => [
      overlayPrices(AppConfig()).stash,
      widget().tabName,
      widget().quadTab,
      widget().folderTab,
      widget().controllerLayout,
      ...Object.values(widget().gridCorrection),
      reader.state.listings,
      viewport.value,
      overlayPrices(AppConfig()).ritual,
    ],
    () => {
      detector.update();
    },
    { immediate: true },
  );
  return detector;
});

/** Returns whether the items on the screen come from the picture, and get a price when the user clicks them. */
export function picksItems(): boolean {
  const { ritual, mismatch } = useStashDetector().state;
  return ritual || mismatch !== null || usesPicture();
}
