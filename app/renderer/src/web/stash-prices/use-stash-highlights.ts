import { createGlobalState } from "@vueuse/core";
import { computed } from "vue";
import { AppConfig } from "@/web/Config";
import { useAppraiser } from "@/web/appraiser/use-appraiser";
import { usePoeninja } from "@/web/background/Prices";
import { canCapture } from "@/web/screen-reading/can-capture";
import { overlayPrices } from "@/web/screen-reading/price-overlay";
import { useViewport } from "@/web/screen-reading/viewport";
import { requireWidget } from "@/web/settings/utils";
import { highlightView, itemRect, thresholdInDivine } from "./highlight-marks";
import {
  boxState,
  CLOSE_BUTTON,
  itemId,
  MODE_BUTTON,
  pricingBoxes,
  readingButton,
  splitBar,
} from "./pricing-mode";
import { countDone } from "./price-counts";
import { useSpotPrices } from "./use-spot-prices";
import { usePicturePricer } from "./use-picture-pricer";
import { usePricingMode } from "./use-pricing-mode";
import { useStashDetector } from "./use-stash-detector";
import type { StashPricesWidget } from "./widget";

/**
 * Returns the app's highlights over the stash tab: what the layer draws, its buttons, and whether it draws anything,
 * which `OverlayWindow.vue` counts as something to show while the game is active.
 */
export const useStashHighlights = createGlobalState(() => {
  const detector = useStashDetector();
  const pricingMode = usePricingMode();
  const picturePricer = usePicturePricer();
  const appraiser = useAppraiser();
  const { spots } = useSpotPrices();
  const viewport = useViewport();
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

  const showsGrid = computed(
    () =>
      overlayPrices(AppConfig()).stash &&
      canCapture() &&
      widget().alignmentView,
  );
  /** The prices of the items, where a click counts more than the appraiser. */
  const prices = computed(
    () => new Map([...appraiser.prices.value, ...picturePricer.prices.value]),
  );
  /** The marks of the priced items, whether or not the pricing mode shows its boxes over them. */
  const marked = computed(() =>
    highlightView({
      open: detector.state.open,
      size: detector.state.size,
      ritual: detector.state.ritual,
      folder: detector.state.folder,
      controller: detector.state.controller,
      grid: detector.state.grid,
      threshold: threshold.value,
      toggles: {
        valuable: widget().highlightValuable,
        trash: widget().highlightTrash,
      },
      alignmentView: showsGrid.value,
      items: detector.state.items.map((item) => ({
        ...item,
        id: itemId(item),
      })),
      prices: prices.value,
      counts: {
        done: countDone(prices.value),
        total: detector.state.items.length + spots.value.length,
      },
    }),
  );

  const view = computed(() => {
    const { marks, bar, cells } = marked.value;
    const parts = bar && splitBar(bar);
    const { grid, size } = detector.state;
    // The whole tab, whose clicks do nothing beside the items
    const tab = itemRect({ x: 0, y: 0, w: size.columns, h: size.rows }, grid);
    // Without a picture nothing tells where the items are, so a click counts everywhere
    const { width, height } = viewport.value;
    const area = canCapture() ? tab : { left: 0, top: 0, width, height };
    const isPricing = parts !== null && pricingMode.isOn.value;
    return {
      marks: isPricing ? [] : marks,
      bar: parts?.bar ?? null,
      cells,
      boxes: isPricing
        ? pricingBoxes({
            grid,
            items: detector.state.items,
            prices: prices.value,
            threshold: threshold.value,
          })
        : [],
      spots: parts
        ? spots.value.map(({ price, ...spot }) => ({
            ...spot,
            state: boxState(price, threshold.value),
            price: price.status === "priced" ? price : null,
          }))
        : [],
      modeButton: parts?.mode ?? null,
      closeButton: parts?.close ?? null,
      shield: isPricing ? area : null,
      reading: parts !== null && detector.state.reading ? tab : null,
    };
  });

  const buttons = computed(() => {
    const { modeButton, closeButton } = view.value;
    return [
      ...(modeButton ? [readingButton(MODE_BUTTON, modeButton)] : []),
      ...(closeButton ? [readingButton(CLOSE_BUTTON, closeButton)] : []),
    ];
  });

  const shown = computed(() => detector.state.open || showsGrid.value);

  return { threshold, view, buttons, shown };
});
