import { createGlobalState } from "@vueuse/core";
import { watch } from "vue";
import { AppConfig } from "@/web/Config";
import { overlayPrices } from "@/web/screen-reading/price-overlay";
import { useViewport } from "@/web/screen-reading/viewport";
import { requireWidget } from "@/web/settings/utils";
import { createStashDetector } from "./stash-detector";
import type { StashPricesWidget } from "./widget";

/** Returns the app's one state of the marks over the stash, which follows the settings and the window. */
export const useStashDetector = createGlobalState(() => {
  const viewport = useViewport();
  const widget = () =>
    requireWidget<StashPricesWidget>("stash-prices", AppConfig());
  const detector = createStashDetector({
    correction: () => widget().gridCorrection,
    viewport: () => viewport.value,
    stashOn: () => overlayPrices(AppConfig()).stash,
    ritualOn: () => overlayPrices(AppConfig()).ritual,
  });
  watch(
    () => [
      ...Object.values(overlayPrices(AppConfig())),
      ...Object.values(widget().gridCorrection),
      viewport.value,
    ],
    () => {
      detector.update();
    },
    { immediate: true },
  );
  return detector;
});
