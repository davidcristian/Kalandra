import { watch } from "vue";
import { useExpeditionPrices } from "@/web/expedition-prices/use-expedition-prices";
import { useGemPricer } from "@/web/expedition-prices/use-gem-pricer";
import { areGemsRunning } from "./gems";

/** Searches each gem of an Expedition panel that a click would search, from the top, while the appraiser runs. */
export function startGemSearches(): void {
  const { rows, searchRow } = useExpeditionPrices();
  watch(
    () =>
      areGemsRunning()
        ? rows.value.flatMap(({ search }, row) =>
            search === "offer" ? [row] : [],
          )
        : [],
    (offered) => {
      for (const row of offered) searchRow(row);
    },
    { immediate: true },
  );
  watch(areGemsRunning, (running) => {
    if (!running) useGemPricer().dropQueue();
  });
}
