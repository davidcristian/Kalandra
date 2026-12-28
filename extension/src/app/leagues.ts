/** Stands in for the app's list of leagues: the page names the league, so nothing is requested. */

import { computed, shallowRef } from "vue";

const selectedId = shallowRef<string | undefined>(undefined);
const selected = computed(() =>
  selectedId.value === undefined
    ? undefined
    : { id: selectedId.value, realm: "pc-ggg", isPopular: true },
);

export const useLeagues = () => ({ selectedId, selected });
