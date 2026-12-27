<template>
  <Widget
    :config="config"
    :removable="false"
    :inline-edit="false"
    :title="t(':name')"
  >
    <div :class="$style.panel">
      <div class="font-semibold mb-1">
        {{ t(":tab", { name: config.tabName }) }}
      </div>
      <div>{{ t(":items_in_tab", { count: state.listings.length }) }}</div>
      <div>{{ t(":last_check", { time: lastCheck }) }}</div>
      <div v-if="nextCheck">{{ t(":next_check", { time: nextCheck }) }}</div>
      <div>{{ t(":searches", { count: searches, budget }) }}</div>
      <div v-if="someLoaded" class="text-orange-400">
        {{ t(":some_loaded", { read: state.read, total: state.total }) }}
      </div>
      <div v-if="noItems" class="text-orange-400">{{ noItems }}</div>
      <div :class="statusClass" class="mt-1">{{ statusText }}</div>
      <detection-line />
      <pricing-panel />
      <button
        class="btn mt-2"
        :disabled="state.status === 'checking'"
        @click="checkNow"
      >
        {{ t(":check_now") }}
      </button>
      <button
        v-if="state.hasMore"
        class="btn mt-2"
        :disabled="state.status === 'checking'"
        @click="readAll"
      >
        {{ t(":read_all") }}
      </button>
    </div>
  </Widget>
</template>

<script lang="ts">
import { computed, defineComponent, PropType, watch } from "vue";
import { DateTime } from "luxon";
import Widget from "../overlay/Widget.vue";
import DetectionLine from "./DetectionLine.vue";
import PricingPanel from "./PricingPanel.vue";
import type { WidgetSpec } from "../overlay/interfaces";
import { AppConfig } from "@/web/Config";
import { useLeagues } from "@/web/background/Leagues";
import { useI18nNs } from "@/web/i18n";
import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import { overlayPrices } from "@/web/screen-reading/price-overlay";
import { usesPicture } from "./picture-mode";
import { READER_TEXT } from "./pricing-text";
import { clampBudget } from "./reader-settings";
import { longSearchCount } from "./stash-requests";
import { useEmptyTabText } from "./use-empty-tab-text";
import { useStashReader } from "./use-stash-reader";
import { stashPricesDefault, type StashPricesWidget } from "./widget";

function clockTime(millis: number): string {
  return DateTime.fromMillis(millis).toLocaleString(DateTime.TIME_SIMPLE);
}

export default defineComponent({
  widget: {
    type: "stash-prices",
    instances: "single",
    initInstance: stashPricesDefault,
  } satisfies WidgetSpec,
  components: { Widget, DetectionLine, PricingPanel },
  props: {
    config: {
      type: Object as PropType<StashPricesWidget>,
      required: true,
    },
  },
  setup(props) {
    const { t } = useI18nNs("stash_prices");
    const reader = useStashReader();
    const leagues = useLeagues();
    const { state } = reader;

    // OverlayWindow.vue mounts every widget at start, so the reader runs while the panel is hidden
    watch(
      () => [
        overlayPrices(AppConfig()).stash,
        props.config.tabName,
        props.config.intervalMinutes,
        props.config.searchBudget,
        props.config.maxItems,
        usesPicture(),
        AppConfig().accountName,
        leagues.selectedId.value,
      ],
      () => {
        reader.refresh();
      },
      { immediate: true },
    );

    return {
      t,
      state,
      lastCheck: computed(() =>
        state.lastCheckAt === null ? t(":never") : clockTime(state.lastCheckAt),
      ),
      nextCheck: computed(() =>
        state.nextCheckAt === null ? null : clockTime(state.nextCheckAt),
      ),
      searches: computed(() => longSearchCount(RATE_LIMIT_RULES.SEARCH) ?? "?"),
      budget: computed(() => clampBudget(props.config.searchBudget)),
      someLoaded: computed(
        () => state.total !== null && state.total > state.read,
      ),
      noItems: useEmptyTabText(),
      statusText: computed(() =>
        usesPicture()
          ? t(":status_picture")
          : t(READER_TEXT[state.status], { error: state.error ?? "" }),
      ),
      statusClass: computed(() => ({
        "text-red-400": state.status === "error",
        "text-orange-400":
          state.status === "budget-reached" ||
          state.status === "rate-limited" ||
          state.status === "no-account",
        "text-gray-500": state.status === "off",
      })),
      checkNow() {
        void reader.checkNow();
      },
      readAll() {
        void reader.readAll();
      },
    };
  },
});
</script>

<style lang="postcss" module>
.panel {
  @apply flex flex-col;
  @apply p-2 min-w-64;
  @apply rounded;
  @apply bg-gray-800 text-gray-200;
  @apply border-4 border-gray-900;
}
</style>
