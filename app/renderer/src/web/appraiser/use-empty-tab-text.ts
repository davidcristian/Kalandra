import { computed } from "vue";
import { AppConfig } from "@/web/Config";
import { useLeagues } from "@/web/background/Leagues";
import { useI18nNs } from "@/web/i18n";
import { emptyTabText } from "./panel-text";
import { appraiserWidget } from "./settings";
import { usePricedTab } from "./use-priced-tab";
import { useStashReader } from "./use-stash-reader";

/** Returns the line that says why the last check of the user's tab found no item, or null, in a component. */
export function useEmptyTabText() {
  const { t } = useI18nNs("appraiser");
  const { state } = useStashReader();
  const isPriced = usePricedTab();
  const leagues = useLeagues();
  return computed(() =>
    emptyTabText(
      state,
      {
        tab: appraiserWidget().tabName,
        league: leagues.selectedId.value ?? "",
        account: AppConfig().accountName.trim(),
        isPriced: isPriced.value,
      },
      (key, values) => t(key, values),
    ),
  );
}
