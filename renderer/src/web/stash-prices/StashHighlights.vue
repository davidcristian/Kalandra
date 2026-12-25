<template>
  <div
    :class="$style.layer"
    :style="{ fontSize: `${fontSize}px` }"
    data-controller-prices
  >
    <div
      v-if="view.cells"
      :class="$style.cells"
      :style="{
        ...rectStyle(view.cells),
        backgroundSize: `${view.cells.cell}px ${view.cells.cell}px`,
      }"
    />
    <div
      v-for="mark of marks"
      :key="mark.id"
      :class="[$style.mark, $style[mark.kind]]"
      :style="rectStyle(mark)"
    >
      <i v-if="mark.kind === 'trash'" class="fas fa-trash" />
      <span v-else-if="mark.price" :class="$style.price">{{ mark.price }}</span>
    </div>
    <div
      v-if="view.shield"
      :class="$style.shield"
      :style="rectStyle(view.shield)"
    />
    <pricing-boxes :boxes="view.boxes" @press="press" @reprice="reprice" />
    <button
      v-if="view.modeButton"
      :class="[$style.mode, { [$style.on]: isPricing }]"
      :style="rectStyle(view.modeButton)"
      :aria-pressed="isPricing"
      @click="press(MODE_BUTTON)"
    >
      {{ t(isPricing ? ":pricing_mode_exit" : ":pricing_mode") }}
    </button>
    <button
      v-if="view.closeButton"
      :class="[$style.mode, $style.close]"
      :style="rectStyle(view.closeButton)"
      :aria-label="t(':close_marks')"
      @click="press(CLOSE_BUTTON)"
    >
      <i class="fas fa-times" />
    </button>
    <div v-if="view.bar" :class="$style.bar" :style="barBox(view.bar)">
      <div
        :class="$style.fill"
        :style="{ width: `${(view.bar.share * 100).toFixed(1)}%` }"
      />
      <span :class="$style.text">{{ barText }}</span>
    </div>
    <mismatch-note
      v-if="view.mismatch"
      :reason="view.mismatch.reason"
      :is-pricing="isPricing"
      :style="barBox(view.mismatch)"
    />
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { useNow } from "@vueuse/core";
import { AppConfig } from "@/web/Config";
import { useLeagues } from "@/web/background/Leagues";
import { useI18nNs } from "@/web/i18n";
import { suggestedPriceText } from "@/web/price-check/trade/suggested-price";
import { requireWidget } from "@/web/settings/utils";
import { type Rect, rectStyle } from "./highlight-marks";
import MismatchNote from "./MismatchNote.vue";
import PricingBoxes from "./PricingBoxes.vue";
import { CLOSE_BUTTON, MODE_BUTTON } from "./pricing-mode";
import {
  emptyTabText,
  holdText,
  listingNames,
  pricingStatusText,
  progressText,
  READER_TEXT,
} from "./pricing-text";
import { usePicturePricer } from "./use-picture-pricer";
import { usePricingMode } from "./use-pricing-mode";
import { NORMAL_SIDE } from "./stash-grid";
import { picksItems, useStashDetector } from "./use-stash-detector";
import { useStashHighlights } from "./use-stash-highlights";
import { useStashPricer } from "./use-stash-pricer";
import { useStashReader } from "./use-stash-reader";
import type { StashPricesWidget } from "./widget";

// The text's size in cells of a normal tab, and the smallest size that stays readable
const FONT_CELLS = 0.28;
const MIN_FONT_PX = 10;

// A long wait reason wraps, so the bar grows down from its height
function barBox(rect: Rect) {
  return { ...rectStyle(rect), height: "auto", minHeight: `${rect.height}px` };
}

export default defineComponent({
  components: { MismatchNote, PricingBoxes },
  setup() {
    const { t } = useI18nNs("stash_prices");
    const { view } = useStashHighlights();
    const { isOn, press, reprice } = usePricingMode();
    const picturePricer = usePicturePricer();
    const detector = useStashDetector();
    const pricer = useStashPricer();
    const reader = useStashReader();
    const leagues = useLeagues();
    const now = useNow({ interval: 1000 });

    return {
      t,
      view,
      isPricing: isOn,
      press,
      reprice,
      MODE_BUTTON,
      CLOSE_BUTTON,
      rectStyle,
      barBox,
      fontSize: computed(() => {
        const { grid, size } = detector.state;
        const normalCell = (grid.cell * size.columns) / NORMAL_SIDE;
        return Math.max(MIN_FONT_PX, Math.round(normalCell * FONT_CELLS));
      }),
      marks: computed(() =>
        view.value.marks.map((mark) => ({
          ...mark,
          price:
            mark.kind === "valuable" && mark.price
              ? suggestedPriceText({ ...mark.price, price: mark.price.value })
                  .price
              : null,
        })),
      ),
      barText: computed(() => {
        const translate = (key: string, values: Record<string, unknown>) =>
          t(key, values);
        if (picksItems()) {
          const { counts, paused } = picturePricer;
          return [
            progressText(
              { counts: counts.value, nextSearchAt: null },
              0,
              translate,
            ),
            holdText(paused.value, translate),
          ]
            .filter(Boolean)
            .join(" · ");
        }
        const progress = progressText(
          pricer.state,
          now.value.getTime(),
          (key, values) => t(key, values),
        );
        const widget = requireWidget<StashPricesWidget>(
          "stash-prices",
          AppConfig(),
        );
        const empty = emptyTabText(
          reader.state,
          widget.tabName,
          leagues.selectedId.value,
          (key, values) => t(key, values),
        );
        if (empty) return empty;
        if (reader.state.listings.length === 0) {
          return t(READER_TEXT[reader.state.status], {
            error: reader.state.error ?? "",
          });
        }
        const status = pricingStatusText(
          pricer.state,
          listingNames(reader.state.listings),
          (key, values) => t(key, values),
        );
        return status ? `${progress} · ${status}` : progress;
      }),
    };
  },
});
</script>

<style lang="postcss" module>
.layer {
  @apply absolute inset-0 overflow-hidden;
  pointer-events: none;
}

.cells {
  @apply absolute border-r border-b border-teal-400/80;
  --line: theme("colors.teal.400 / 80%");
  background-image: linear-gradient(to right, var(--line) 1px, transparent 1px),
    linear-gradient(to bottom, var(--line) 1px, transparent 1px);
}

.mark {
  @apply absolute flex items-center justify-center;
}

.valuable {
  @apply border-2 border-yellow-400 bg-yellow-400/10;
  align-items: flex-end;
}

.trash {
  @apply border-2 border-red-600 bg-red-900/50 text-red-300;
}

.unpriced {
  @apply border border-dashed border-gray-400/80;
}

.pricing {
  @apply border border-blue-300/60;
}

.price {
  @apply w-full text-center whitespace-nowrap leading-tight;
  @apply bg-black/75 text-yellow-300;
}

.bar {
  @apply absolute flex items-center rounded overflow-hidden bg-gray-900/90;
  @apply border border-gray-600;
}

/* A click beside an item would close the overlay as one on its background */
.shield {
  @apply absolute;
  pointer-events: auto;
}

.mode {
  @apply absolute rounded whitespace-nowrap leading-none;
  @apply border border-blue-300 bg-gray-900 text-blue-200;
  font-size: 0.85em;
  pointer-events: auto;
}

.mode:hover {
  @apply bg-gray-700;
}

.close:hover {
  @apply border-red-400 text-red-300;
}

.on {
  @apply bg-blue-900;
}

.fill {
  @apply absolute inset-y-0 left-0 bg-green-700/80;
}

.text {
  @apply relative px-2 py-0.5 leading-tight text-gray-100;
  font-size: 0.85em;
}
</style>
