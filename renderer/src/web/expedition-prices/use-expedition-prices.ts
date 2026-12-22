import { createGlobalState } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { logToMain } from "@/web/background/log-to-main";
import { type DbQuery, usePoeninja } from "@/web/background/Prices";
import { isTownOrHideout, useClientLog } from "@/web/client-log/client-log";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import { requireWidget } from "@/web/settings/utils";
import type { Viewport } from "@/web/stash-prices/stash-grid";
import { openCapture } from "@/web/stash-prices/shared-capture";
import type { GemReward } from "./gem-pricer";
import { readText } from "./read-text";
import type { RewardIndex, RewardText } from "./reward-names";
import {
  gameDataIndex,
  priceText,
  rewardQuery,
  rewardValue,
} from "./reward-price";
import { createRewardWatcher } from "./reward-watcher";
import { useGemPricer } from "./use-gem-pricer";

/** A row of the open panel with its price, in CSS pixels of the overlay. */
export interface PricedRow {
  left: number;
  top: number;
  width: number;
  height: number;
  /** The price of the whole reward, or of one item of it when `each` is set; null without a price. */
  price: string | null;
  /** How far the trade search of a gem is that has no price yet, or null for a row that is not searched. */
  search: "queued" | "searching" | "budget-reached" | "too-few" | null;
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
  const gems = useGemPricer();
  let index: RewardIndex | null = null;

  const priceOf = (query: DbQuery) =>
    poeninja.findPriceByQuery(query)?.primaryValue;

  /** Returns the gem that a reward names, when only a trade search can price it. */
  function gemToSearch(reward: RewardText): GemReward | null {
    const query = rewardQuery((index ??= gameDataIndex()), reward);
    if (query?.ns !== "GEM" || priceOf(query) !== undefined) return null;
    return { name: query.name, level: reward.level ?? undefined };
  }

  function searchState(gem: GemReward | null): PricedRow["search"] {
    if (!gem) return null;
    const price = gems.priceOf(gem);
    if (!price) return gems.state.budgetReached ? "budget-reached" : "queued";
    return price.status === "searching" || price.status === "too-few"
      ? price.status
      : null;
  }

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
    openCapture,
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
    [() => watcher.state.rewards, () => poeninja.loadedAt.value] as const,
    ([rewards, loaded]) => {
      if (rewards.length > 0) poeninja.queuePricesFetch();
      gems.want(
        loaded
          ? rewards.flatMap(({ reward }) => gemToSearch(reward) ?? [])
          : [],
      );
    },
  );

  const rows = computed<PricedRow[]>(() => {
    const { rewards } = watcher.state;
    // findPriceByQuery is not reactive, so this reads the load time
    if (rewards.length === 0 || !poeninja.loadedAt.value) return [];
    const names = (index ??= gameDataIndex());
    // Something else in the game can look like the panel's rows, but its text names no item
    if (!rewards.some(({ reward }) => rewardQuery(names, reward))) return [];
    const searched = rewards.map(({ reward }) => gemToSearch(reward));
    const values = rewards.map(({ reward }, i) => {
      const gem = searched[i];
      const price = gem ? gems.priceOf(gem) : undefined;
      return price?.status === "priced"
        ? { value: price.value, each: false }
        : rewardValue(names, reward, priceOf);
    });
    const best = Math.max(...values.map((worth) => worth?.value ?? 0));
    return rewards.map(({ left, top, width, height }, i) => {
      const worth = values[i];
      return {
        left,
        top,
        width,
        height,
        price: worth ? priceText(worth.value, priceOf) : null,
        search: searchState(searched[i]),
        each: worth?.each ?? false,
        best: worth !== null && worth.value === best,
      };
    });
  });

  return { rows };
});
