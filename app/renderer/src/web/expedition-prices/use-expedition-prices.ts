import { createGlobalState } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { type DbQuery, usePoeninja } from "@/web/background/Prices";
import type { GameFrame } from "@/web/screen-reading/game-frame";
import { useViewport } from "@/web/screen-reading/viewport";
import type { GemReward } from "./gem-pricer";
import { readText } from "./read-text";
import type { RewardText } from "./reward-names";
import {
  gameDataIndex,
  priceText,
  rewardQuery,
  rewardValue,
} from "./reward-price";
import { type PanelReward, readRewards } from "./reward-reader";
import { useGemPricer } from "./use-gem-pricer";

/** How far a trade search of a gem is that has no price; `offer` is a button that starts it. */
export type SearchState =
  | "offer"
  | "failed"
  | "queued"
  | "searching"
  | "budget-reached"
  | "too-few";

/** A row of the open panel with its price, in CSS pixels of the overlay. */
export interface PricedRow {
  left: number;
  top: number;
  width: number;
  height: number;
  /** The price of the whole reward, or of one item of it when `each` is set; null without a price. */
  price: string | null;
  /** The trade search of the row, or null for a row that has a price or cannot be searched. */
  search: SearchState | null;
  /** When the trade search of the first row that waits goes out, or null for another row or an unknown time. */
  searchAt: number | null;
  each: boolean;
  /** Whether no other row of the panel is worth more. */
  best: boolean;
}

// How far a row can move, in CSS pixels, between two readings that show the same list
const SAME_PLACE = 4;

function isSameList(a: readonly PanelReward[], b: readonly PanelReward[]) {
  return (
    a.length === b.length &&
    a.every(
      ({ top, reward }, i) =>
        Math.abs(top - b[i].top) <= SAME_PLACE &&
        reward.name === b[i].reward.name,
    )
  );
}

/** Returns the app's prices of the Runeshape Combinations panel, as the last key press read it. */
export const useExpeditionPrices = createGlobalState(() => {
  const poeninja = usePoeninja();
  const viewport = useViewport();
  const gems = useGemPricer();
  const rewards = shallowRef<PanelReward[]>([]);

  const priceOf = (query: DbQuery) =>
    poeninja.findPriceByQuery(query)?.primaryValue;

  /** Returns the gem that a reward names, when only a trade search can price it. */
  function gemToSearch(reward: RewardText): GemReward | null {
    const query = rewardQuery(gameDataIndex(), reward);
    if (query?.ns !== "GEM" || priceOf(query) !== undefined) return null;
    return {
      name: query.name,
      level: reward.level ?? undefined,
      exactLevel: AppConfig().exactGemLevels,
    };
  }

  function searchState(gem: GemReward | null): SearchState | null {
    if (!gem) return null;
    const status = gems.priceOf(gem)?.status;
    if (status === "priced") return null;
    if (status === "searching" || status === "too-few") return status;
    if (gems.isQueued(gem)) {
      return gems.state.paused === "budget-reached"
        ? "budget-reached"
        : "queued";
    }
    if (AppConfig().alternativePricing) return status ?? "offer";
    return status === "failed" ? null : "queued";
  }

  function hide() {
    rewards.value = [];
    gems.dropQueue();
  }

  /**
   * Prices the panel that a frame shows, or hides the prices when it shows none or the list they already show.
   * Returns whether the frame shows the panel.
   */
  async function read(frame: GameFrame): Promise<boolean> {
    const found = await readRewards(
      frame,
      viewport.value,
      async (image) => await readText(image),
    );
    // Something else in the game can look like the panel's rows, but its text names no item
    const isPanel = found.some(({ reward }) =>
      rewardQuery(gameDataIndex(), reward),
    );
    if (!isPanel || isSameList(found, rewards.value)) {
      hide();
      return isPanel;
    }
    poeninja.queuePricesFetch();
    gems.dropQueue();
    rewards.value = found;
    return true;
  }

  const rows = computed<PricedRow[]>(() => {
    // findPriceByQuery is not reactive, so this reads the load time
    if (rewards.value.length === 0 || !poeninja.loadedAt.value) return [];
    const searched = rewards.value.map(({ reward }) => gemToSearch(reward));
    const values = rewards.value.map(({ reward }, i) => {
      const gem = searched[i];
      const price = gem ? gems.priceOf(gem) : undefined;
      return price?.status === "priced"
        ? { value: price.value, each: false }
        : rewardValue(gameDataIndex(), reward, priceOf);
    });
    const searches = searched.map(searchState);
    const next = searched.findIndex(
      (gem, i) => gem && searches[i] === "queued" && gems.isNext(gem),
    );
    const best = Math.max(...values.map((worth) => worth?.value ?? 0));
    return rewards.value.map(({ left, top, width, height }, i) => {
      const worth = values[i];
      return {
        left,
        top,
        width,
        height,
        price: worth ? priceText(worth.value, priceOf) : null,
        search: searches[i],
        searchAt: i === next ? gems.state.nextSearchAt : null,
        each: worth?.each ?? false,
        best: worth !== null && worth.value === best,
      };
    });
  });

  /** Searches the gem of a row on the trade site. */
  function searchRow(row: number) {
    const reward = rewards.value.at(row)?.reward;
    const gem = reward ? gemToSearch(reward) : null;
    if (gem) gems.ask(gem);
  }

  /** Searches every gem of the panel that has no price, from the top. */
  function searchAll() {
    rewards.value.forEach((_, row) => {
      searchRow(row);
    });
  }

  watch(
    () =>
      [
        rewards.value,
        poeninja.loadedAt.value,
        AppConfig().alternativePricing,
        AppConfig().exactGemLevels,
      ] as const,
    ([, loaded, onClick, exact], [, , , wasExact]) => {
      // The gems that wait were asked for with the other levels
      if (exact !== wasExact) gems.dropQueue();
      // Only the price file tells which gems need a search
      if (loaded && !onClick) searchAll();
    },
  );

  return { rows, read, hide, searchRow };
});

/** Returns whether a row shows a button that searches it. */
export function hasButton({ search }: Pick<PricedRow, "search">): boolean {
  return search === "offer" || search === "failed";
}
