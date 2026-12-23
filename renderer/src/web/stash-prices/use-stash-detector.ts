import { createGlobalState } from "@vueuse/core";
import { watch } from "vue";
import { AppConfig } from "@/web/Config";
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
    settings: widget,
    listings: () => reader.state.listings,
    hasUnread: () => (reader.state.total ?? 0) > reader.state.read,
    viewport: () => viewport.value,
    usesPicture,
  });
  watch(
    () => [
      widget().enabled,
      widget().tabName,
      widget().quadTab,
      ...Object.values(widget().gridCorrection),
      reader.state.listings,
      viewport.value,
    ],
    () => {
      detector.update();
    },
    { immediate: true },
  );
  return detector;
});
