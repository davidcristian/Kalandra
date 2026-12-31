<template>
  <div :class="$style.layer" data-controller-prices>
    <template v-for="(row, index) of placed" :key="row.top">
      <button
        v-if="row.button"
        :class="[$style.price, $style.button]"
        :style="row.style"
        @click="searchRow(index, 'click')"
      >
        {{ t(NO_PRICE[row.search ?? "none"]) }}
      </button>
      <div
        v-else
        :class="[$style.price, { [$style.best]: row.best }]"
        :style="row.style"
      >
        <template v-if="row.price === null">
          <i
            v-if="row.search === 'searching'"
            class="fas fa-spinner fa-spin mr-2 text-blue-300"
          />
          <span class="text-gray-400">{{
            row.searchAt === null
              ? t(NO_PRICE[row.search ?? "none"])
              : t(":next_search", { seconds: secondsTo(row.searchAt) })
          }}</span>
        </template>
        <template v-else>{{
          row.each ? t(":each", [row.price]) : row.price
        }}</template>
      </div>
    </template>
  </div>
</template>

<script lang="ts">
import { useNow } from "@vueuse/core";
import { computed, defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import { buttonRect, pricePlace } from "./price-place";
import { hasButton, useExpeditionPrices } from "./use-expedition-prices";

// What a row without a price shows
const NO_PRICE = {
  "none": ":no_price",
  "upcoming": ":queued",
  "offer": ":search",
  "failed": ":search_again",
  "queued": ":queued",
  "searching": ":searching",
  "too-few": ":too_few",
  "budget-reached": ":budget_reached",
};

/** The prices beside the rows of the Runeshape Combinations panel, and the buttons that search a gem. */
export default defineComponent({
  setup() {
    const { t } = useI18nNs("expedition_prices");
    const { rows, searchRow } = useExpeditionPrices();
    const now = useNow({ interval: 1000 });

    return {
      t,
      NO_PRICE,
      searchRow,
      secondsTo: (time: number) =>
        Math.max(0, Math.ceil((time - now.value.getTime()) / 1000)),
      placed: computed(() =>
        rows.value.map((row) => {
          const { left, top, height, fontSize } = pricePlace(row);
          const button = hasButton(row);
          return {
            ...row,
            button,
            style: {
              left: `${left}px`,
              top: `${top}px`,
              height: `${height}px`,
              fontSize: `${fontSize}px`,
              width: button ? `${buttonRect(row).width}px` : undefined,
            },
          };
        }),
      ),
    };
  },
});
</script>

<style lang="postcss" module>
.layer {
  @apply absolute inset-0 overflow-hidden;
  pointer-events: none;
}

.price {
  @apply absolute flex items-center px-2 whitespace-nowrap leading-none;
  @apply rounded border border-gray-600 bg-black/75 text-yellow-300;
}

.button {
  @apply justify-center rounded border border-blue-300 bg-gray-900;
  @apply text-blue-200;
  pointer-events: auto;
}

.button:hover {
  @apply bg-gray-700;
}

.best {
  @apply border-yellow-400;
}
</style>
