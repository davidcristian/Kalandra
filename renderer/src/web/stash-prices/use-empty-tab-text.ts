import { computed } from "vue";
import { AppConfig } from "@/web/Config";
import { useLeagues } from "@/web/background/Leagues";
import { useI18nNs } from "@/web/i18n";
import { requireWidget } from "@/web/settings/utils";
import { emptyTabText } from "./pricing-text";
import { usePricedTab } from "./use-priced-tab";
import { useStashReader } from "./use-stash-reader";
import type { StashPricesWidget } from "./widget";

/** Returns the line that says why the last check of the user's tab found no item, or null, in a component. */
export function useEmptyTabText() {
  const { t } = useI18nNs("stash_prices");
  const { state } = useStashReader();
  const isPriced = usePricedTab();
  const leagues = useLeagues();
  return computed(() =>
    emptyTabText(
      state,
      {
        tab: requireWidget<StashPricesWidget>("stash-prices", AppConfig())
          .tabName,
        league: leagues.selectedId.value ?? "",
        account: AppConfig().accountName.trim(),
        isPriced: isPriced.value,
      },
      (key, values) => t(key, values),
    ),
  );
}
