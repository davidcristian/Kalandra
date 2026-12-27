import { createGlobalState } from "@vueuse/core";
import { ITEM_BY_REF } from "@/assets/data";
import { ItemCategory } from "@/parser/meta";
import { createVirtualItem } from "@/parser/ParsedItem";
import { AppConfig } from "@/web/Config";
import { logToMain } from "@/web/background/log-to-main";
import { useLeagues } from "@/web/background/Leagues";
import { requireWidget } from "@/web/settings/utils";
import { searchPrice } from "@/web/stash-prices/price-item";
import { readerReserve } from "@/web/stash-prices/pricer-state";
import { clampBudget } from "@/web/stash-prices/reader-settings";
import {
  holdFetch,
  searchHold,
  searchWait,
} from "@/web/stash-prices/search-hold";
import { noteQueueError } from "@/web/stash-prices/queue-block";
import { longSearchCount } from "@/web/stash-prices/stash-requests";
import { useStashReader } from "@/web/stash-prices/use-stash-reader";
import type { StashPricesWidget } from "@/web/stash-prices/widget";
import { createGemPricer } from "./gem-pricer";

/** Returns the app's one pricer of the Expedition gems, which lets the user's price checks and the stash reader go first. */
export const useGemPricer = createGlobalState(() => {
  const leagues = useLeagues();
  const reader = useStashReader();

  /** Returns whether the 6 hour count reached the budget less the searches of the stash reader, as for the stash prices. */
  function isOverBudget(): boolean {
    const settings = requireWidget<StashPricesWidget>(
      "stash-prices",
      AppConfig(),
    );
    return (
      (longSearchCount() ?? 0) >=
      clampBudget(settings.searchBudget) - readerReserve(settings)
    );
  }

  function pause(): string | null {
    if (reader.state.status === "checking") return "reading";
    const reason = searchHold();
    if (reason === "price-check-open" || reason === "busy") return reason;
    if (!AppConfig().alternativePricing && isOverBudget()) {
      return "budget-reached";
    }
    return reason;
  }

  return createGemPricer({
    leagueId: () => leagues.selectedId.value,
    pause,
    waitMs: searchWait,
    search: async ({ name, level, exactLevel }, league) => {
      const info = ITEM_BY_REF("GEM", name)?.[0];
      if (!info) return { status: "too-few" };
      return await searchPrice(
        createVirtualItem({
          info,
          category: ItemCategory.Gem,
          gemLevel: level,
        }),
        {
          league,
          accountName: AppConfig().accountName,
          // With this setting on, only a click on a gem's button searches it
          sender: AppConfig().alternativePricing ? "main" : "queue",
          holdFetch,
          exactGemLevel: exactLevel,
        },
      );
    },
    onError: (error) => {
      if (!AppConfig().alternativePricing) noteQueueError(error);
    },
    log: (message) => {
      logToMain("warn", message);
    },
  });
});
