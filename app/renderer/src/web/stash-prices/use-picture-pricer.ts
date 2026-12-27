import { createGlobalState, until } from "@vueuse/core";
import { computed, watch } from "vue";
import type { ParsedItem } from "@/parser";
import { AppConfig } from "@/web/Config";
import { logToMain } from "@/web/background/log-to-main";
import { usePoeninja } from "@/web/background/Prices";
import { useLeagues } from "@/web/background/Leagues";
import { createPicturePricer } from "./picture-pricer";
import { priceWithoutSearch, searchPrice } from "./price-item";
import { countPrices } from "./pricer-state";
import { holdFetch, searchHold } from "./search-hold";
import { createSearchQueue } from "./search-queue";
import { useStashDetector } from "./use-stash-detector";

/** The longest wait for the price file, after which an item is searched. */
const FILE_TIMEOUT_MS = 5000;

/** Returns the app's one pricer of the items in the hotkey's picture, which forgets them with each new picture. */
export const usePicturePricer = createGlobalState(() => {
  const leagues = useLeagues();
  const detector = useStashDetector();
  const poeninja = usePoeninja();
  const queue = createSearchQueue<ParsedItem>({
    keyOf: (item) => item.rawText,
    label: "a stash item",
    leagueId: () => leagues.selectedId.value,
    pause: searchHold,
    search: async (item, league, isAgain) =>
      await searchPrice(item, {
        league,
        accountName: AppConfig().accountName,
        sender: "main",
        holdFetch,
        isAgain,
      }),
    log: (message) => {
      logToMain("warn", message);
    },
  });
  const pricer = createPicturePricer({
    leagueId: () => leagues.selectedId.value,
    priceFile: () =>
      poeninja.initialLoading()
        ? until(poeninja.initialLoading).toBe(false, {
            timeout: FILE_TIMEOUT_MS,
          })
        : null,
    withoutSearch: priceWithoutSearch,
    queue,
  });
  watch(
    () => detector.state.items,
    () => {
      pricer.clear();
    },
  );
  return {
    ...pricer,
    counts: computed(() => ({
      ...countPrices(pricer.prices.value),
      listings: detector.state.items.length,
    })),
    /** Why the next search waits, or null. */
    paused: computed(() =>
      queue.state.queue.length > 0 ? queue.state.paused : null,
    ),
  };
});
