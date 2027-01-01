import { createGlobalState } from "@vueuse/core";
import { computed, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { useLeagues } from "@/web/background/Leagues";
import { isHideout, useClientLog } from "@/web/client-log/client-log";
import { requireWidget } from "@/web/settings/utils";
import type { ItemPlace } from "@/web/stash-prices/picture-items";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import type { TabLayout } from "@/web/stash-prices/stash-grid";
import { useStashDetector } from "@/web/stash-prices/use-stash-detector";
import type { StashPricesWidget } from "@/web/stash-prices/widget";
import { QUICK_CHECKS } from "./stash-reader";
import { isLikelyTab, pricesAt } from "./tab-items";
import { createTabMemory } from "./tab-memory";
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
  const memory = createTabMemory();
  const found = computed(
    () => shown.value && memory.match(shown.value, reader.state.listings),
  );
  /** The listings of the items that are still at their places, while the tab does not match. */
  const part = computed(() =>
    shown.value && !found.value
      ? memory.matchPart(shown.value, reader.state.listings)
      : null,
  );
  const listingAt = computed(() => found.value ?? part.value);
  /** The picture that showed when the user moved the grid, whose items were read at other pixels. */
  let outdated: typeof shown.value = null;
  watch(
    [shown, listingAt, () => reader.state.listings],
    ([items, foundAt, listings]) => {
      if (items && items !== outdated) {
        memory.remember(items, foundAt, listings);
      }
    },
  );
  // The reader also forgets its listings for another tab, account or league
  watch(
    () => reader.state.listings,
    (listings) => {
      memory.forgetUnlisted(listings);
    },
  );
  // As text, since each saved setting replaces the whole config
  watch(
    () =>
      Object.values(
        requireWidget<StashPricesWidget>("stash-prices", AppConfig())
          .gridCorrection,
      ).join(),
    () => {
      outdated = shown.value;
      memory.forget();
    },
  );
  watch(shown, (items) => {
    if (!items || !runningSettings().enabled) return;
    // The items of a tab that does not match can have changed since the last check
    const isUsers =
      found.value !== null || isLikelyTab(items, reader.state.listings);
    reader.tabOpened(isUsers ? QUICK_CHECKS : 1);
  });

  return {
    /** The note that says why the user's open tab can lack prices, or null. */
    tabNote: useTabNote(reader.state, shown, () => found.value !== null),
    /** The price of each item in the open tab that has one, by `itemId()`, and none for another tab than the user's. */
    prices: computed<ReadonlyMap<string, ListingPrice>>(() =>
      listingAt.value
        ? pricesAt(listingAt.value, pricer.state.prices)
        : new Map(),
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
