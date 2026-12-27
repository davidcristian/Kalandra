import { createGlobalState } from "@vueuse/core";
import { watch } from "vue";
import { createPricedLook } from "./priced-tab";
import { readerSources, useStashReader } from "./use-stash-reader";

/** Returns the app's one look for priced items in the user's tab, after each check that found no item in it. */
export const usePricedTab = createGlobalState(() => {
  const { state } = useStashReader();
  const { look, isPriced } = createPricedLook(readerSources());
  watch(
    () => [state.status, state.lastCheckAt],
    () => {
      if (state.status === "waiting" && state.listings.length === 0) {
        void look(); // logs its own failure
      }
    },
  );
  return isPriced;
});
