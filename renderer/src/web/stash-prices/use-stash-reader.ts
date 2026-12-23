import { createGlobalState } from "@vueuse/core";
import { AppConfig } from "@/web/Config";
import { useLeagues } from "@/web/background/Leagues";
import { priceCheckConfig } from "@/web/price-check/price-check-config";
import { listingSettings } from "./picture-mode";
import { createStashReader } from "./stash-reader";

/** Returns the app's one stash reader, which reads the stash prices widget's settings, the account name and the league. */
export const useStashReader = createGlobalState(() => {
  const leagues = useLeagues();
  return createStashReader({
    settings: listingSettings,
    accountName: () => AppConfig().accountName,
    leagueId: () => leagues.selectedId.value,
    priceCheckShown: () => priceCheckConfig().wmWants === "show",
  });
});
