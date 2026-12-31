import { createGlobalState } from "@vueuse/core";
import { onMounted } from "vue";
import { AppConfig } from "@/web/Config";
import { useLeagues } from "@/web/background/Leagues";
import { priceCheckConfig } from "@/web/price-check/price-check-config";
import { overlayPrices } from "@/web/screen-reading/price-overlay";
import type { ReaderSettings } from "./reader-settings";
import { createServerSwitch } from "./server-switch";
import { createStashReader, type ReaderSources } from "./stash-reader";
import { appraiserWidget, isWanted } from "./settings";

/** Returns the app's one state of the server's switch. */
export const useServerSwitch = createGlobalState(createServerSwitch);

/** Returns whether the server allows the pricing. */
export function isAvailable(): boolean {
  // Lets a developer run it before the server has the file; a production build leaves this out
  if (import.meta.env.DEV && import.meta.env.VITE_APPRAISER === "on") {
    return true;
  }
  return useServerSwitch().isAllowed();
}

/** Asks the server when a component mounts. The settings can be in a window of their own, which has no answer yet. */
export function checkSwitchOnMount(): void {
  onMounted(() => {
    if (!isAvailable()) void useServerSwitch().check(); // logs its own failure
  });
}

/** Returns whether the pricing may run: the user wants it, and the server allows it. */
export const isRunning = () => isWanted() && isAvailable();

/** Returns the settings of the reader and the pricer of the tab, which send nothing while `enabled` is false. */
export function runningSettings(): ReaderSettings {
  return {
    ...appraiserWidget(),
    enabled: isRunning() && overlayPrices(AppConfig()).stash,
  };
}

/** Returns what a search of the user's tab reads from the app. */
export function readerSources(): ReaderSources {
  const leagues = useLeagues();
  return {
    settings: runningSettings,
    accountName: () => AppConfig().accountName,
    leagueId: () => leagues.selectedId.value,
    priceCheckShown: () => priceCheckConfig().wmWants === "show",
  };
}

/** Returns the app's one stash reader, which reads the widget's settings, the account name and the league. */
export const useStashReader = createGlobalState(() =>
  createStashReader(readerSources()),
);
