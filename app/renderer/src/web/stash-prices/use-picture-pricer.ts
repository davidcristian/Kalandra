import { createGlobalState } from "@vueuse/core";
import { computed, watch } from "vue";
import type { ParsedItem } from "@/parser";
import { AppConfig } from "@/web/Config";
import { logToMain } from "@/web/background/log-to-main";
import { useLeagues } from "@/web/background/Leagues";
import { shareFinished } from "@/web/price-check/sharing/share-search";
import { createPicturePricer } from "./picture-pricer";
import { priceFileLoad } from "./price-file";
import { priceWithoutSearch, searchPrice } from "./price-item";
import { holdFetch, searchHold } from "./search-hold";
import { createSearchQueue } from "./search-queue";
import { useStashDetector } from "./use-stash-detector";

/** Returns the app's one pricer of the clicked items, which forgets them with each new picture. */
export const usePicturePricer = createGlobalState(() => {
  const leagues = useLeagues();
  const detector = useStashDetector();
  const queue = createSearchQueue<ParsedItem>({
    keyOf: (item) => item.rawText,
    label: "a stash item",
    leagueId: () => leagues.selectedId.value,
    pause: searchHold,
    search: async (item, league, isAgain) =>
      await searchPrice(item, {
        league,
        accountName: AppConfig().accountName,
        onFinished: shareFinished(item, league, "stash"),
        holdFetch,
        isAgain,
      }),
    log: (message) => {
      logToMain("warn", message);
    },
  });
  const pricer = createPicturePricer({
    leagueId: () => leagues.selectedId.value,
    priceFile: priceFileLoad,
    withoutSearch: priceWithoutSearch,
    queue,
  });
  watch(
    () => detector.state.reads,
    () => {
      pricer.clear();
    },
  );
  return {
    ...pricer,
    /** Why the next search waits, or null. */
    paused: computed(() =>
      queue.state.queue.length > 0 ? queue.state.paused : null,
    ),
  };
});
