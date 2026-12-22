<template>
  <div :class="$style.layer">
    <div
      v-for="row of placed"
      :key="row.top"
      :class="[$style.price, { [$style.best]: row.best }]"
      :style="row.style"
    >
      <span v-if="row.price === null" class="text-gray-400">{{
        t(":no_price")
      }}</span>
      <template v-else>{{
        row.each ? t(":each", [row.price]) : row.price
      }}</template>
    </div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import { useExpeditionPrices } from "./use-expedition-prices";

// The panel's frame right of the rows, as a share of a row's width
const FRAME_WIDTH = 0.105;
const FONT_SHARE = 0.48;
const MAX_FONT_ROW = 0.09;

/** The prices beside the rows of the open Runeshape Combinations panel. */
export default defineComponent({
  setup() {
    const { t } = useI18nNs("expedition_prices");
    const { rows } = useExpeditionPrices();

    return {
      t,
      placed: computed(() =>
        rows.value.map((row) => ({
          ...row,
          style: {
            left: `${row.left + row.width * (1 + FRAME_WIDTH)}px`,
            top: `${row.top}px`,
            height: `${row.height}px`,
            // A wrapped row is twice as high, and its price as large as the others
            fontSize: `${Math.min(row.height, row.width * MAX_FONT_ROW) * FONT_SHARE}px`,
          },
        })),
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
  @apply rounded border border-gray-600 bg-gray-900/90 text-gray-100;
}

.best {
  @apply border-yellow-400 text-yellow-300;
}
</style>
