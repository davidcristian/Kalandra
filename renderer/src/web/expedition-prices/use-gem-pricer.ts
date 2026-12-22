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
import {
  type PricerStatus,
  searchPause,
} from "@/web/stash-prices/pricer-state";
import { holdForFetch, RETRY_MS } from "@/web/stash-prices/stash-requests";
import { useStashReader } from "@/web/stash-prices/use-stash-reader";
import type { StashPricesWidget } from "@/web/stash-prices/widget";
import { createGemPricer } from "./gem-pricer";

/** The requests that the gems leave free in each of the site's longer windows, for the user's own price checks. */
export const LEFT_FREE = 5;

/** Returns whether the limiters have more requests free than the gems leave to the user. */
function hasSpare(limiters: Iterable<RateLimiter>): boolean {
  return Array.from(limiters).every(
    ({ max, available }) => max <= 2 * LEFT_FREE || available > LEFT_FREE,
  );
}

const priceCheckShown = () => priceCheckConfig().wmWants === "show";

/** Returns the app's one pricer of the Expedition gems, which searches within the rules of the stash prices. */
export const useGemPricer = createGlobalState(() => {
  const leagues = useLeagues();
  const reader = useStashReader();

  function pause(): PricerStatus | null {
    const reason = searchPause(
      requireWidget<StashPricesWidget>("stash-prices", AppConfig()),
      priceCheckShown(),
      reader.state.status === "checking",
    );
    if (reason) return reason;
    return hasSpare(RATE_LIMIT_RULES.SEARCH) && hasSpare(RATE_LIMIT_RULES.FETCH)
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
