<template>
  <div :class="$style.note" role="status">
    <div :class="$style.reason">
      <i class="fas fa-exclamation-triangle" />
      {{ t(REASON_TEXT[reason], { tab }) }}
    </div>
    <template v-if="!isPricing">
      <div>{{ t(":price_by_click") }}</div>
      <div v-if="needsAccount">{{ t(":whole_tab_account") }}</div>
      <div v-else-if="emptyText">{{ emptyText }}</div>
      <div v-else>{{ t(":whole_tab", { tab }) }}</div>
    </template>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, type PropType } from "vue";
import { AppConfig } from "@/web/Config";
import { useI18nNs } from "@/web/i18n";
import { requireWidget } from "@/web/settings/utils";
import type { TabMismatch } from "./stash-detector";
import { useEmptyTabText } from "./use-empty-tab-text";
import { useStashReader } from "./use-stash-reader";
import type { StashPricesWidget } from "./widget";

const REASON_TEXT: Record<TabMismatch, string> = {
  "other-tab": ":other_tab",
  "no-items": ":no_listings",
};

/** The note under the progress bar that says why the items of the open tab need a click each. */
export default defineComponent({
  props: {
    reason: { type: String as PropType<TabMismatch>, required: true },
    isPricing: { type: Boolean, required: true },
  },
  setup() {
    const { t } = useI18nNs("stash_prices");
    const { state } = useStashReader();
    return {
      t,
      REASON_TEXT,
      emptyText: useEmptyTabText(),
      tab: computed(
        () =>
          requireWidget<StashPricesWidget>("stash-prices", AppConfig()).tabName,
      ),
      needsAccount: computed(() => state.status === "no-account"),
    };
  },
});
</script>

<style lang="postcss" module>
.note {
  @apply absolute rounded px-2 py-1 leading-tight;
  @apply border border-orange-400 bg-gray-900/90 text-gray-100;
  font-size: 0.85em;
}

.reason {
  @apply font-semibold text-orange-400;
}
</style>
