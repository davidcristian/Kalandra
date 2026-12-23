<template>
  <div
    v-for="box of placed"
    :key="box.id"
    :class="[
      $style.box,
      $style[box.state],
      { [$style.clickable]: box.isClickable },
    ]"
    :style="rectStyle(box)"
    :role="box.isClickable ? 'button' : undefined"
    :aria-label="box.label"
    data-controller-stop
    @click="box.isClickable && $emit('press', box.id)"
  >
    <span v-if="ICONS[box.state]" :class="$style.icon">
      <i :class="ICONS[box.state]" />
    </span>
    <span v-else-if="box.text" :class="$style.price">{{ box.text }}</span>
    <button
      v-if="box.isDone"
      :class="[$style.again, { [$style.onHover]: box.isSmall }]"
      :aria-label="t(':price_again')"
      data-controller-click
      @click="$emit('reprice', box.id)"
    >
      <i class="fas fa-redo" />
    </button>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, type PropType } from "vue";
import { useI18nNs } from "@/web/i18n";
import { suggestedPriceText } from "@/web/price-check/trade/suggested-price";
import { rectStyle } from "./highlight-marks";
import type { BoxState, PricingBox } from "./pricing-mode";

const ICONS: Partial<Record<BoxState, string>> = {
  offer: "fas fa-scale-balanced",
  failed: "fas fa-exclamation-triangle",
  waiting: "fas fa-hourglass-half",
  searching: "fas fa-spinner fa-spin",
};

/** A box smaller than this has no place for its price and the button beside each other. */
const SMALL_PX = 45;

/** The boxes of the pricing mode around the items in the tab, which are buttons while a click prices them. */
export default defineComponent({
  props: {
    boxes: { type: Array as PropType<PricingBox[]>, required: true },
  },
  emits: {
    press: (id: string) => typeof id === "string",
    reprice: (id: string) => typeof id === "string",
  },
  setup(props) {
    const { t } = useI18nNs("stash_prices");
    return {
      t,
      ICONS,
      rectStyle,
      placed: computed(() =>
        props.boxes.map((box) => ({
          ...box,
          isSmall: Math.min(box.width, box.height) < SMALL_PX,
          label: box.isClickable
            ? t(box.state === "failed" ? ":price_again" : ":price_item")
            : undefined,
          text:
            box.price &&
            suggestedPriceText({ ...box.price, price: box.price.value }).price,
        })),
      ),
    };
  },
});
</script>

<style lang="postcss" module>
.box {
  @apply absolute flex items-center justify-center;
  @apply border border-blue-300/80 text-blue-200;
  pointer-events: auto;
}

.failed {
  @apply border-2 border-orange-400 text-orange-400;
}

.valuable {
  @apply border-2 border-yellow-400 bg-yellow-400/10;
  align-items: flex-end;
}

.trash {
  @apply border-2 border-red-600 bg-red-900/50;
  align-items: flex-end;
}

.none {
  @apply border-dashed border-gray-400/80;
}

.clickable {
  cursor: pointer;
}

.clickable:hover {
  @apply border-2 border-blue-300 bg-blue-400/20;
}

.again {
  @apply absolute px-1 py-0.5 leading-none text-blue-200;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}

.onHover {
  visibility: hidden;
}

.box:hover > .onHover {
  visibility: visible;
}

.again:hover {
  @apply text-white;
}

.icon {
  @apply px-1 py-0.5 leading-none;
}

.price {
  @apply w-full text-center whitespace-nowrap leading-tight;
  @apply bg-black/75 text-yellow-300;
}
</style>
