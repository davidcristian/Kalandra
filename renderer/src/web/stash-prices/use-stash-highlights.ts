import { createGlobalState } from "@vueuse/core";
import { computed } from "vue";
import { AppConfig } from "@/web/Config";
import { usePoeninja } from "@/web/background/Prices";
import { requireWidget } from "@/web/settings/utils";
import { highlightView, itemRect, thresholdInDivine } from "./highlight-marks";
import { usesPicture } from "./picture-mode";
import {
  CLOSE_BUTTON,
  itemId,
  MODE_BUTTON,
  pricingBoxes,
  readingButton,
  splitBar,
} from "./pricing-mode";
import { sideOf } from "./stash-grid";
import { usePicturePricer } from "./use-picture-pricer";
import { usePricingMode } from "./use-pricing-mode";
import { useStashDetector } from "./use-stash-detector";
import { useStashPricer } from "./use-stash-pricer";
import { useStashReader } from "./use-stash-reader";
import type { StashPricesWidget } from "./widget";

/**
 * Returns the app's highlights over the stash tab: what the layer draws, its buttons, and whether it draws anything,
 * which `OverlayWindow.vue` counts as something to show while the game is active.
 */
export const useStashHighlights = createGlobalState(() => {
  const reader = useStashReader();
  const pricer = useStashPricer();
  const detector = useStashDetector();
  const pricingMode = usePricingMode();
  const picturePricer = usePicturePricer();
  const poeninja = usePoeninja();
  const widget = () =>
    requireWidget<StashPricesWidget>("stash-prices", AppConfig());

  const threshold = computed(() => {
    const { trashThreshold } = widget();
    // findPriceByQuery is not reactive, so this reads the load time, and the rate that a league change clears
    if (
      (!poeninja.loadedAt.value || poeninja.xchgRate.value === undefined) &&
      trashThreshold.currency !== "div"
    ) {
      return null;
    }
    return thresholdInDivine(
      trashThreshold,
      (name) => poeninja.findPriceByQuery({ ns: "ITEM", name })?.primaryValue,
    );
  });

  const common = computed(() => ({
    open: detector.state.open,
    quad: detector.state.quad,
    folder: detector.state.folder,
    controller: detector.state.controller,
    grid: detector.state.grid,
    threshold: threshold.value,
    toggles: {
      valuable: widget().highlightValuable,
      trash: widget().highlightTrash,
    },
    alignmentView: widget().alignmentView,
  }));

  /** The marks of the listings, or with the pricing mode those of the items in the picture. */
  const marked = computed(() => {
    if (!usesPicture()) {
      return highlightView({
        ...common.value,
        listings: reader.state.listings,
        prices: pricer.state.prices,
        counts: pricer.state.counts,
      });
    }
    return highlightView({
      ...common.value,
      listings: detector.state.items.map((item) => ({
        ...item,
        id: itemId(item),
      })),
      prices: picturePricer.prices.value,
      counts: picturePricer.counts.value,
    });
  });

  const view = computed(() => {
    const { marks, bar, cells } = marked.value;
    const parts = bar && splitBar(bar, usesPicture());
    const { items, grid, quad } = detector.state;
    const side = sideOf(quad);
    const isPricing = parts !== null && pricingMode.isOn.value;
    return {
      marks: isPricing ? [] : marks,
      bar: parts?.bar ?? null,
      cells,
      boxes: isPricing
        ? pricingBoxes({
            grid,
            items,
            prices: picturePricer.prices.value,
            threshold: threshold.value,
          })
        : [],
      modeButton: parts?.mode ?? null,
      closeButton: parts?.close ?? null,
      // The whole tab, whose clicks do nothing beside the items
      shield: isPricing
        ? itemRect({ x: 0, y: 0, w: side, h: side }, grid)
        : null,
    };
  });

  const buttons = computed(() => {
    const { modeButton, closeButton } = view.value;
    return [
      ...(modeButton ? [readingButton(MODE_BUTTON, modeButton)] : []),
      ...(closeButton ? [readingButton(CLOSE_BUTTON, closeButton)] : []),
    ];
  });

  const shown = computed(
    () => widget().enabled && (detector.state.open || widget().alignmentView),
  );

  return { threshold, view, buttons, shown };
});
