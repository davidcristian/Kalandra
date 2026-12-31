import { createGlobalState } from "@vueuse/core";
import { computed, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { useLeagues } from "@/web/background/Leagues";
import { isHideout, useClientLog } from "@/web/client-log/client-log";
import type { ItemPlace } from "@/web/stash-prices/picture-items";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import type { TabLayout } from "@/web/stash-prices/stash-grid";
import { useStashDetector } from "@/web/stash-prices/use-stash-detector";
import { QUICK_CHECKS } from "./stash-reader";
import { matchTab, pricesAt } from "./tab-items";
import { startGemSearches } from "./start-gem-searches";
import { usePricedTab } from "./use-priced-tab";
import { useStashPricer } from "./use-stash-pricer";
import { useTabNote } from "./use-tab-note";
import {
  runningSettings,
  useServerSwitch,
  useStashReader,
} from "./use-stash-reader";
import { appraiserWidget, isWanted } from "./settings";

/**
 * Runs the appraiser of the user's tab and of the Expedition gems, and returns what the marks over the stash take from it. This is all that
 * the rest of the app uses of this folder, beside its widget, its settings, `gems.ts` and `queue-block.ts`.
 */
export const useAppraiser = createGlobalState(() => {
  const reader = useStashReader();
  const pricer = useStashPricer();
  const detector = useStashDetector();
  const serverSwitch = useServerSwitch();
  const leagues = useLeagues();
  const { area } = useClientLog();
  usePricedTab();
  startGemSearches();

  watch(
    isWanted,
    (wanted) => {
      if (wanted)
        void serverSwitch.check(); // logs its own failure
      else serverSwitch.stop();
    },
    { immediate: true },
  );
  watch(
    () => {
      const { tabName, intervalMinutes, searchBudget, maxItems } =
        appraiserWidget();
      return [
        runningSettings().enabled,
        // An answer after a long pause of the computer starts a reader that stopped meanwhile
        serverSwitch.answeredAt.value,
        tabName,
        intervalMinutes,
        searchBudget,
        maxItems,
        AppConfig().accountName,
        leagues.selectedId.value,
      ];
    },
    () => {
      reader.refresh();
    },
    { immediate: true },
  );
  watch(
    () => (AppConfig().readClientLog ? area.value : null),
    (entered) => {
      if (entered !== null && isHideout(entered)) reader.enterHideout();
    },
  );
  watch(
    () => Host.browserLink.value.isConnected,
    (isConnected) => {
      if (isConnected) reader.browserConnected();
    },
  );

  /** The items of the open stash tab, or null. */
  const shown = computed(() =>
    detector.state.open && !detector.state.ritual ? detector.state.items : null,
  );
  const found = computed(
    () => shown.value && matchTab(shown.value, reader.state.listings),
  );
  watch(shown, (items) => {
    if (!items || !runningSettings().enabled) return;
    // The items of a tab that does not match can have changed since the last check
    reader.tabOpened(found.value ? QUICK_CHECKS : 1);
  });

  return {
    /** The note that says why the user's open tab has no prices, or null. */
    tabNote: useTabNote(reader.state, shown, () => found.value !== null),
    /** The price of each item in the open tab that has one, by `itemId()`, and none for another tab than the user's. */
    prices: computed<ReadonlyMap<string, ListingPrice>>(() =>
      found.value ? pricesAt(found.value, pricer.state.prices) : new Map(),
    ),
    /** Returns the user's tab for the marks where no picture shows the open one, or undefined without listings. */
    tabWithoutPicture(): { layout: TabLayout; items: ItemPlace[] } | undefined {
      const { listings } = reader.state;
      if (listings.length === 0) return undefined;
      const { quadTab, folderTab, controllerLayout } = appraiserWidget();
      return {
        layout: {
          quad: quadTab,
          folder: folderTab,
          controller: controllerLayout,
        },
        items: listings.map(({ x, y, w, h }) => ({ x, y, w, h })),
      };
    },
  };
});
