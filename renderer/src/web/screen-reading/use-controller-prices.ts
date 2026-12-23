import { computed, shallowRef, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { isCopying, pricesUse } from "@/web/controller/prices-use";
import {
  hasButton,
  useExpeditionPrices,
} from "@/web/expedition-prices/use-expedition-prices";
import { CLOSE_BUTTON, MODE_BUTTON } from "@/web/stash-prices/pricing-mode";
import { usePricingMode } from "@/web/stash-prices/use-pricing-mode";
import {
  picksItems,
  useStashDetector,
} from "@/web/stash-prices/use-stash-detector";

/**
 * Gives the overlay the focus while prices with buttons show that a controller asked for, and lets the controller use
 * only those buttons. Returns a function that takes whether a controller asked for the prices that show.
 */
export function useControllerPrices(): (byController: boolean) => void {
  const detector = useStashDetector();
  const expedition = useExpeditionPrices();
  const pricingMode = usePricingMode();
  const isAsked = shallowRef(false);

  const hasUse = computed(() => {
    if (detector.state.open) return picksItems();
    return (
      AppConfig().alternativePricing &&
      expedition.rows.value.some(
        (row) =>
          hasButton(row) ||
          row.search === "queued" ||
          row.search === "searching",
      )
    );
  });

  function end() {
    pricesUse.value = null;
    isAsked.value = false;
  }

  function endInGame() {
    end();
    Host.sendEvent({ name: "OVERLAY->MAIN::focus-game", payload: undefined });
  }

  function close() {
    if (detector.state.open) pricingMode.press(CLOSE_BUTTON);
    else expedition.hide();
  }

  function back() {
    if (pricingMode.isOn.value) pricingMode.press(MODE_BUTTON);
    else if (detector.state.open) close();
    // The player compares the prices with the list in the game
    else endInGame();
  }

  watch([isAsked, hasUse], ([asked, usable]) => {
    if (pricesUse.value) {
      if (!usable) endInGame();
    } else if (asked && usable) {
      pricesUse.value = { back, close };
      Host.sendEvent({
        name: "OVERLAY->MAIN::focus-overlay",
        payload: { byController: true },
      });
    }
  });
  Host.onEvent("MAIN->OVERLAY::focus-change", ({ overlay }) => {
    if (pricesUse.value && !overlay && !isCopying()) end();
  });

  return (byController) => {
    isAsked.value = byController;
  };
}
