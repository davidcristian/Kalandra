import { watch } from "vue";
import { useLeagues } from "@/web/background/Leagues";
import { gemText } from "@/web/expedition-prices/gem-pricer";
import { useExpeditionPrices } from "@/web/expedition-prices/use-expedition-prices";
import { useGemPricer } from "@/web/expedition-prices/use-gem-pricer";
import {
  findSavedPrices,
  itemName,
  savesPrices,
} from "@/web/saved-prices/saved-prices";
import { areGemsRunning } from "./gems";

/**
 * Searches each gem of an Expedition panel that needs a search, from the top, while the appraiser runs. A gem whose
 * price the user's account has already needs none.
 */
export function startGemSearches(): void {
  const { rows, gemOf, searchRow } = useExpeditionPrices();
  const gems = useGemPricer();
  const leagues = useLeagues();

  const upcomingRows = () =>
    rows.value.flatMap(({ search }, row) =>
      search === "upcoming" ? [row] : [],
    );

  /** Shows the saved prices of the gems in these rows. */
  async function settleSaved(upcoming: number[], league: string) {
    const wanted = upcoming.flatMap((row) => gemOf(row) ?? []);
    const found = await findSavedPrices(
      wanted.map((gem) => itemName(league, gemText(gem))),
    );
    // The queue stores a price for the league of now
    if (league !== leagues.selectedId.value) return;
    wanted.forEach((gem, index) => {
      const price = found[index];
      if (price && !gems.isQueued(gem)) gems.settle(gem, price);
    });
  }

  watch(
    upcomingRows,
    async (upcoming) => {
      const league = leagues.selectedId.value;
      if (upcoming.length > 0 && league !== undefined && savesPrices()) {
        await settleSaved(upcoming, league); // It handles its own errors
      }
      // The panel can have changed meanwhile, so this reads its rows again
      for (const row of upcomingRows()) searchRow(row, "appraiser");
    },
    { immediate: true },
  );
  watch(areGemsRunning, (running) => {
    if (!running) gems.dropQueue();
  });
}
