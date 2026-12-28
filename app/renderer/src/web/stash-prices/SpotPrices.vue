<template>
  <div
    v-for="spot of placed"
    :key="spot.id"
    :class="[$style.spot, $style[spot.state]]"
    :style="{ left: `${spot.x}px`, top: `${spot.y}px` }"
  >
    <i v-if="ICONS[spot.state]" :class="ICONS[spot.state]" />
    <span v-if="spot.text">{{ spot.text }}</span>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, type PropType } from "vue";
import { useI18nNs } from "@/web/i18n";
import { suggestedPriceText } from "@/web/price-check/trade/suggested-price";
import type { ItemMark } from "./highlight-marks";
import type { BoxState } from "./pricing-mode";

interface ShownSpot {
  id: string;
  x: number;
  y: number;
  state: BoxState;
  price: ItemMark["price"];
}

const SPINNER = "fas fa-spinner fa-spin";
const ICONS: Partial<Record<BoxState, string>> = {
  failed: "fas fa-exclamation-triangle",
  waiting: SPINNER,
  searching: SPINNER,
  trash: "fas fa-trash",
};

/** The prices of the items that the user clicked without a picture of the tab, each where the click was. */
export default defineComponent({
  props: {
    spots: { type: Array as PropType<ShownSpot[]>, required: true },
  },
  setup(props) {
    const { t } = useI18nNs("stash_prices");
    return {
      ICONS,
      placed: computed(() =>
        props.spots.map(({ price, ...spot }) => ({
          ...spot,
          text: price
            ? suggestedPriceText({ ...price, price: price.value }).price
            : spot.state === "none"
              ? t(":no_price")
              : null,
        })),
      ),
    };
  },
});
</script>

<style lang="postcss" module>
.spot {
  @apply absolute flex items-center gap-1 px-1.5 py-1 rounded;
  @apply whitespace-nowrap leading-none border-2;
  @apply border-blue-300 bg-gray-900 text-blue-200;
  transform: translate(-50%, -50%);
}

.valuable {
  @apply border-yellow-400 bg-black text-yellow-300;
}

.trash {
  @apply border-red-600 bg-red-900 text-red-200;
}

.none {
  @apply border-dashed border-gray-400 text-gray-200;
}

.failed {
  @apply border-orange-400 text-orange-400;
}
</style>
