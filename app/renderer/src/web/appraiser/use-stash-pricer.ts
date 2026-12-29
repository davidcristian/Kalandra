import { createGlobalState } from "@vueuse/core";
import { watch } from "vue";
import { AppConfig } from "@/web/Config";
import { useLeagues } from "@/web/background/Leagues";
import { priceCheckConfig } from "@/web/price-check/price-check-config";
import { savesPrices } from "@/web/saved-prices/saved-prices";
import { createStashPricer } from "./stash-pricer";
import { runningSettings, useStashReader } from "./use-stash-reader";

/** Returns the app's one stash pricer, which prices the listings of the app's one reader while it runs. */
export const useStashPricer = createGlobalState(() => {
  const reader = useStashReader();
  const leagues = useLeagues();
  const pricer = createStashPricer({
    settings: runningSettings,
    listings: () => reader.state.listings,
    leagueId: () => leagues.selectedId.value,
    accountName: () => AppConfig().accountName,
    priceCheckShown: () => priceCheckConfig().wmWants === "show",
    readerChecking: () => reader.state.status === "checking",
    usesSavedPrices: savesPrices,
  });
  // The reader replaces its list on each change, and empties it when it stops
  watch(
    () => reader.state.listings,
    () => {
      pricer.sync();
    },
    { immediate: true },
  );
  return pricer;
});
