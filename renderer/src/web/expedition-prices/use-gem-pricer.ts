import { createGlobalState } from "@vueuse/core";
import { ITEM_BY_REF } from "@/assets/data";
import { ItemCategory } from "@/parser/meta";
import { createVirtualItem } from "@/parser/ParsedItem";
import { AppConfig } from "@/web/Config";
import { logToMain } from "@/web/background/log-to-main";
import { useLeagues } from "@/web/background/Leagues";
import { priceCheckConfig } from "@/web/price-check/price-check-config";
import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import type { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import { requireWidget } from "@/web/settings/utils";
import { searchPrice } from "@/web/stash-prices/price-item";
import { readerReserve } from "@/web/stash-prices/pricer-state";
import { clampBudget } from "@/web/stash-prices/reader-settings";
import {
  hasQueue,
  holdForFetch,
  longSearchCount,
  RETRY_MS,
  waitTime,
} from "@/web/stash-prices/stash-requests";
import { useStashReader } from "@/web/stash-prices/use-stash-reader";
import type { StashPricesWidget } from "@/web/stash-prices/widget";
import { createGemPricer } from "./gem-pricer";
import { SEARCH_ON_CLICK } from "./search-mode";

/** The requests that the gems leave free in each of the site's longer windows, for the user's own price checks. */
export const LEFT_FREE = 5;

/** Returns whether the limiters have more requests free than the gems leave to the user. */
function hasSpare(limiters: Iterable<RateLimiter>): boolean {
  return Array.from(limiters).every(
    ({ max, available }) => max <= 2 * LEFT_FREE || available > LEFT_FREE,
  );
}

const priceCheckShown = () => priceCheckConfig().wmWants === "show";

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
    if (priceCheckShown()) return "price-check-open";
    if (reader.state.status === "checking") return "reading";
    const limits = [RATE_LIMIT_RULES.SEARCH, RATE_LIMIT_RULES.FETCH];
    if (limits.some(hasQueue)) return "busy";
    if (!SEARCH_ON_CLICK && isOverBudget()) return "budget-reached";
    return limits.every((limit) => waitTime(limit) === 0 && hasSpare(limit))
      ? null
      : "rate-limited";
  }

  return createGemPricer({
    leagueId: () => leagues.selectedId.value,
    pause,
    search: async ({ name, level }, league) => {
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
          holdFetch: async () =>
            await holdForFetch({
              priceCheckShown,
              deadline: Date.now() + 2 * RETRY_MS,
              stopped: () => false,
              onPause: () => undefined,
            }),
        },
      );
    },
    log: (message) => {
      logToMain("warn", message);
    },
  });
});
