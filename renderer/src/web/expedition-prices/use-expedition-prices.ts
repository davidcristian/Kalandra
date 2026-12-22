import { createGlobalState } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { logToMain } from "@/web/background/log-to-main";
import { usePoeninja } from "@/web/background/Prices";
import { isTownOrHideout, useClientLog } from "@/web/client-log/client-log";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import { suggestedPriceText } from "@/web/price-check/trade/suggested-price";
import { requireWidget } from "@/web/settings/utils";
import { openGameCapture } from "@/web/stash-prices/frame-source";
import type { Viewport } from "@/web/stash-prices/stash-grid";
import { browserCapture } from "@/web/stash-prices/use-stash-detector";
import { readText } from "./read-text";
import type { RewardIndex } from "./reward-names";
import { gameDataIndex, rewardQuery, rewardValue } from "./reward-price";
import { createRewardWatcher, FRAME_MS } from "./reward-watcher";

/** A row of the open panel with its price, in CSS pixels of the overlay. */
export interface PricedRow {
  left: number;
  top: number;
  width: number;
  height: number;
  /** The price of the whole reward, or of one item of it when `each` is set; null without a price. */
  price: string | null;
  each: boolean;
  /** Whether no other row of the panel is worth more. */
  best: boolean;
}

function readViewport(): Viewport {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: window.devicePixelRatio,
  };
}

/** Returns the app's prices of the open Runeshape Combinations panel, which follow the setting, the area and the game's focus. */
export const useExpeditionPrices = createGlobalState(() => {
  const poeninja = usePoeninja();
  const { area } = useClientLog();
  const viewport = shallowRef(readViewport());
  let index: RewardIndex | null = null;

  // The panel is only in areas with an Expedition, and the area counts only while the log is read
  const inTown = () =>
    AppConfig().readClientLog &&
    area.value !== null &&
    isTownOrHideout(area.value);
  const wanted = () =>
    requireWidget<PriceCheckWidget>("price-check", AppConfig())
      .expeditionPrices &&
    Host.isElectron &&
    navigator.userAgent.includes("Windows") &&
    AppConfig().language === "en" &&
    Host.focus.value.game &&
    !inTown();

  const watcher = createRewardWatcher({
    wanted,
    viewport: () => viewport.value,
    openCapture: async () =>
      await openGameCapture(browserCapture(), 1000 / FRAME_MS),
    readText: async (image) => await readText(image),
    log: (message) => {
      logToMain("warn", message);
    },
  });

  window.addEventListener("resize", () => {
    viewport.value = readViewport();
  });
  watch(
    wanted,
    () => {
      watcher.update();
    },
    { immediate: true },
  );
  watch(
    () => watcher.state.rewards,
    (rewards) => {
      if (rewards.length > 0) poeninja.queuePricesFetch();
    },
  );

  const rows = computed<PricedRow[]>(() => {
    const { rewards } = watcher.state;
    // findPriceByQuery is not reactive, so this reads the load time
    if (rewards.length === 0 || !poeninja.loadedAt.value) return [];
    const names = (index ??= gameDataIndex());
    // Something else in the game can look like the panel's rows, but its text names no item
    if (!rewards.some(({ reward }) => rewardQuery(names, reward))) return [];
    const values = rewards.map(({ reward }) =>
      rewardValue(
        names,
        reward,
        (query) => poeninja.findPriceByQuery(query)?.primaryValue,
      ),
    );
    const best = Math.max(...values.map((worth) => worth?.value ?? 0));
    return rewards.map(({ left, top, width, height }, i) => {
      const worth = values[i];
      const value = worth?.value ?? 0;
      return {
        left,
        top,
        width,
        height,
        price: worth
          ? suggestedPriceText({ price: value, low: value, high: value }).price
          : null,
        each: worth?.each ?? false,
        best: worth !== null && value === best,
      };
    });
  });

  return { rows };
});
