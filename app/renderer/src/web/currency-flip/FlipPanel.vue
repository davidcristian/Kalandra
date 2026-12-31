<template>
  <div :class="$style.panel" :style="style">
    <div class="mb-1 text-gray-400">{{ t(":name") }}</div>
    <div v-if="problem" class="text-orange-300">
      {{ t(problem.text, { key, error: problem.error ?? "" }) }}
    </div>
    <template v-if="item">
      <div class="text-base text-gray-100">{{ nameOf(item) }}</div>
      <div
        v-for="rate of rates"
        :key="`${rate.want}/${rate.have}`"
        :class="rate.isFarOff ? 'text-orange-300' : 'text-gray-400'"
      >
        {{ t(rateLabel(rate)) }}
        {{ rate.wantAmount }} {{ short(rate.want) }} : {{ rate.haveAmount }}
        {{ short(rate.have) }}
        <span v-if="rate.isFarOff">{{ t(":far_off") }}</span>
      </div>
      <template v-if="best">
        <div class="mt-2 text-lg" :class="COLORS[best.result]">
          {{ percent(best.margin) }} {{ t(RESULTS[best.result]) }}
        </div>
        <div class="text-gray-100">
          <div>{{ t(":spend", [amount(best.stake), short(best.start)]) }}</div>
          <div>
            {{ t(":buy", [amount(best.stake * best.bought), nameOf(item)]) }}
          </div>
          <div>
            {{ t(":sell", [amount(best.stake * best.sold), short(best.end)]) }}
          </div>
          <div>
            {{
              t(":back", [amount(best.stake * best.back), short(best.start)])
            }}
          </div>
        </div>
        <div class="text-gray-400">
          1 {{ short(best.end) }} = {{ amount(best.back / best.sold) }}
          {{ short(best.start) }}
          <span v-if="best.baseSource !== 'read'">{{
            t(SOURCES[best.baseSource])
          }}</span>
        </div>
        <div :class="COLORS[best.result]">
          {{
            t(":gain", [signed(best.stake * best.margin), short(best.start)])
          }}
        </div>
        <div v-if="others.length" class="mt-2">
          <div class="text-gray-400">{{ t(":others") }}</div>
          <div
            v-for="flip of others"
            :key="`${flip.start}/${flip.end}`"
            :class="COLORS[flip.result]"
          >
            {{ t(":route", [short(flip.start), short(flip.end)]) }}
            {{ percent(flip.margin) }} {{ t(RESULTS[flip.result]) }}
          </div>
        </div>
      </template>
      <div v-else-if="hasTrade" class="mt-2 text-gray-300">
        {{ t(next.side === "buy" ? ":next_buy" : ":next_sell", next) }}
      </div>
      <div v-else class="mt-2 text-orange-300">
        {{ t(":no_rates", { key }) }}
      </div>
    </template>
    <div class="mt-2 border-t border-gray-700 pt-1 text-gray-400">
      {{ t(":close_hint", { key }) }}
    </div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { ITEM_BY_REF } from "@/assets/data";
import { AppConfig } from "@/web/Config";
import { flipKeyText } from "@/web/controller/binding-text";
import { useI18nNs } from "@/web/i18n";
import { useViewport } from "@/web/screen-reading/viewport";
import {
  exampleStake,
  type FlipResult,
  flipResult,
  marginPercent,
  nextTrade,
  type PairRate,
  type RateSource,
} from "./flip-math";
import { useCurrencyFlip } from "./use-currency-flip";

const WIDTH = 300;
const GAP = 8;

const COLORS: Record<FlipResult, string> = {
  "worth-it": "text-green-400",
  "marginal": "text-yellow-300",
  "loss": "text-red-400",
  "check": "text-orange-300",
};
const RESULTS: Record<FlipResult, string> = {
  "worth-it": ":worth_it",
  "marginal": ":marginal",
  "loss": ":loss",
  "check": ":check",
};
const SOURCES: Record<Exclude<RateSource, "read">, string> = {
  opposite: ":opposite",
  hourly: ":hourly",
};
const SHORT: Partial<Record<string, string>> = {
  "Chaos Orb": "chaos",
  "Divine Orb": "div",
  "Exalted Orb": "ex",
};

/** Returns an item's name in the language of the game, from its English one. */
const nameOf = (refName: string) =>
  ITEM_BY_REF("ITEM", refName)?.at(0)?.name ?? refName;
const amount = (value: number) =>
  String(value < 1000 ? Number(value.toPrecision(4)) : Math.round(value));

/** The flips of the item that the last key press read, the best one in full, beside the Currency Exchange. */
export default defineComponent({
  setup() {
    const { t } = useI18nNs("currency_flip");
    const { item, rates, flips, problem, place } = useCurrencyFlip();
    const viewport = useViewport();
    const isTrade = ({ want, have }: PairRate) =>
      want === item.value || have === item.value;
    const key = computed(() => flipKeyText(AppConfig(), t));

    return {
      t,
      item,
      rates,
      problem,
      key,
      nameOf,
      amount,
      COLORS,
      RESULTS,
      SOURCES,
      hasTrade: computed(() => rates.value.some(isTrade)),
      rateLabel: (rate: PairRate) =>
        rate.want === item.value
          ? ":buy_rate"
          : isTrade(rate)
            ? ":sell_rate"
            : ":base_rate",
      next: computed(() => {
        const name = item.value ?? "";
        const { side, currencies } = nextTrade(name, rates.value);
        return {
          side,
          item: nameOf(name),
          currencies: currencies.map(nameOf).join(" / "),
          key: key.value,
        };
      }),
      best: computed(() => {
        const flip = flips.value.at(0);
        return (
          flip && {
            ...flip,
            result: flipResult(flip),
            stake: exampleStake(flip),
          }
        );
      }),
      others: computed(() =>
        flips.value
          .slice(1)
          .map((flip) => ({ ...flip, result: flipResult(flip) })),
      ),
      style: computed(() => {
        const right = viewport.value.width - WIDTH - GAP;
        const left = place.value
          ? place.value.left + place.value.width + GAP
          : right;
        return {
          width: `${WIDTH}px`,
          left: `${Math.max(0, Math.min(right, left))}px`,
          top: `${Math.max(GAP, place.value?.top ?? viewport.value.height / 3)}px`,
        };
      }),
      short: (name: string) => SHORT[name] ?? nameOf(name),
      signed: (value: number) => `${value > 0 ? "+" : ""}${amount(value)}`,
      percent: (margin: number) => {
        const shown = marginPercent(margin);
        return `${shown > 0 ? "+" : ""}${shown.toFixed(1)}%`;
      },
    };
  },
});
</script>

<style lang="postcss" module>
.panel {
  @apply absolute rounded border border-gray-600 bg-gray-900/90 px-3 py-2;
  @apply text-sm leading-snug;
  pointer-events: none;
}
</style>
