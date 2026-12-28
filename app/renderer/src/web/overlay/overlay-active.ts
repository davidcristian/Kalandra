import { computed, shallowRef, watch } from "vue";
import { Host } from "@/web/background/IPC";
import { pricesUse } from "@/web/controller/prices-use";
import { usePricingMode } from "@/web/stash-prices/use-pricing-mode";

/**
 * Returns whether the overlay is open with its widgets, and whether it shows only the pricing mode. The buttons of the
 * prices need the focus too, but no widget shows then. `onFocus` is called at each change with the first of the two.
 */
export function useOverlayActive(onFocus: (isActive: boolean) => void) {
  const { isCopying, isOn: isPricing } = usePricingMode();
  const active = shallowRef(!Host.isElectron);
  const focus = shallowRef({ overlay: active.value });
  const usesPrices = computed(
    () => pricesUse.value !== null || isPricing.value,
  );
  // Main gives the game the focus a moment after the prices end, and the widgets would flash until then
  const hidesWidgets = shallowRef(false);

  Host.onEvent("MAIN->OVERLAY::focus-change", (state) => {
    // The game has the focus only for a moment while the pricing mode copies an item
    if (!state.overlay && isCopying()) return;
    hidesWidgets.value = usesPrices.value;
    focus.value = state;
  });
  watch(
    usesPrices,
    (uses) => {
      if (uses) hidesWidgets.value = true;
    },
    { flush: "sync" },
  );
  watch(
    [focus, hidesWidgets],
    ([state, hidden]) => {
      active.value = state.overlay && !hidden;
      onFocus(active.value);
    },
    { flush: "sync" },
  );
  return { active, isPricing };
}
