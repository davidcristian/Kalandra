import { createGlobalState } from "@vueuse/core";
import { ITEM_BY_REF } from "@/assets/data";
import { ItemCategory } from "@/parser/meta";
import { createVirtualItem } from "@/parser/ParsedItem";
import { AppConfig } from "@/web/Config";
import { areGemsRunning, gemPause } from "@/web/appraiser/gems";
import { noteQueueError } from "@/web/appraiser/queue-block";
import { logToMain } from "@/web/background/log-to-main";
import { useLeagues } from "@/web/background/Leagues";
import { shareFinished } from "@/web/price-check/sharing/share-search";
import { searchPrice } from "@/web/stash-prices/price-item";
import {
  holdFetch,
  searchHold,
  searchWait,
} from "@/web/stash-prices/search-hold";
import {
  itemName,
  savePrice,
  savesPrices,
} from "@/web/saved-prices/saved-prices";
import { createGemPricer, gemText } from "./gem-pricer";

/** Returns the app's one pricer of the Expedition gems, which lets the user's price checks go first. */
export const useGemPricer = createGlobalState(() => {
  const leagues = useLeagues();
  return createGemPricer({
    leagueId: () => leagues.selectedId.value,
    pause: () => gemPause() ?? searchHold(),
    waitMs: searchWait,
    search: async (reward, league) => {
      const { name, level, exactLevel, askedBy } = reward;
      // Not areGemsRunning(), which can change while the gem waits
      const isClicked = askedBy === "click";
      const info = ITEM_BY_REF("GEM", name)?.[0];
      if (!info) return { status: "too-few" };
      const gem = createVirtualItem({
        info,
        category: ItemCategory.Gem,
        gemLevel: level,
      });
      const price = await searchPrice(gem, {
        league,
        accountName: AppConfig().accountName,
        // Only a search that the user started with a click is shared
        ...(isClicked && {
          onFinished: shareFinished(gem, league, "expedition"),
        }),
        holdFetch,
        sender: isClicked ? "main" : "appraiser",
        exactGemLevel: exactLevel,
      });
      if (typeof price !== "string" && !isClicked && savesPrices()) {
        void savePrice(itemName(league, gemText(reward)), price); // logs its own failure
      }
      return price;
    },
    onError: (error) => {
      if (areGemsRunning()) noteQueueError(error);
    },
    log: (message) => {
      logToMain("warn", message);
    },
  });
});
