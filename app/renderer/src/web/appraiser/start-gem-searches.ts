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
 * Searches each gem of an Expedition panel that a click would search, from the top, while the appraiser runs. A gem whose
 * price the user's account has already needs no search.
 */
export function startGemSearches(): void {
  const { rows, gemOf, searchRow } = useExpeditionPrices();
  const gems = useGemPricer();
  const leagues = useLeagues();

  const offeredRows = () =>
    areGemsRunning()
      ? rows.value.flatMap(({ search }, row) =>
          search === "offer" ? [row] : [],
        )
      : [];

  /** Shows the saved prices of the gems in these rows. */
  async function settleSaved(offered: number[], league: string) {
    const wanted = offered.flatMap((row) => gemOf(row) ?? []);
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
    offeredRows,
    async (offered) => {
      const league = leagues.selectedId.value;
      if (offered.length > 0 && league !== undefined && savesPrices()) {
        await settleSaved(offered, league); // It handles its own errors
      }
      // The panel can have changed meanwhile, so this reads its rows again
      for (const row of offeredRows()) searchRow(row);
    },
    { immediate: true },
  );
  watch(areGemsRunning, (running) => {
    if (!running) gems.dropQueue();
  });
}
