/** The sign-in to the trade site that the searches use, for the steps of the guided setup. */

import { createGlobalState } from "@vueuse/core";
import { shallowRef, watch } from "vue";
import type { BrowserLinkState } from "@ipc/browser-link";
import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";
import { tradeApi } from "@/web/price-check/trade/search-site";
import { isBrowserSite } from "@/web/price-check/trade/trade-route";
import { checkSignIn } from "./check-sign-in";

/** Returns the app's one state of the sign-in, which forgets what a check found when the trade site or the language changes. */
export const useSiteSignIn = createGlobalState(() => {
  const isFound = shallowRef(false);
  let changes = 0;
  watch(
    [() => tradeApi().host, () => AppConfig().language],
    () => {
      changes += 1;
      isFound.value = false;
    },
    { flush: "sync" },
  );

  return {
    /** Returns what main says, or on a trade site that main says nothing about what the last check found. */
    link(): BrowserLinkState {
      const link = Host.browserLink.value;
      if (isBrowserSite()) return link;
      return { ...link, isSignedIn: null, isAppSignedIn: isFound.value };
    },
    /** Returns whether the searches are signed in. */
    async check(leagueId: string): Promise<boolean> {
      const before = changes;
      let isSignedIn = false;
      try {
        isSignedIn = await checkSignIn(leagueId);
        return isSignedIn;
      } finally {
        // The site can change while the check waits for an answer
        if (changes === before) isFound.value = isSignedIn;
      }
    },
  };
});
