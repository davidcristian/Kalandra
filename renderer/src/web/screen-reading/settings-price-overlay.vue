<template>
  <div class="p-2" :class="hasController ? 'w-[33rem]' : 'max-w-md'">
    <div class="mb-4 flex items-center gap-x-4 rounded bg-gray-900 p-2">
      <div class="flex-1">{{ t("price_overlay.league_account") }}</div>
      <button class="btn shrink-0" @click="$emit('open-page', 'price-check')">
        {{ t("price_overlay.open_price_check") }}
      </button>
    </div>
    <client-log-box
      :config="config"
      use="prices"
      @open-general="$emit('open-page', 'general')"
    />
    <div
      v-if="!suggestedPrice"
      class="mb-4 flex items-center gap-x-4 rounded bg-gray-900 p-2"
    >
      <div class="flex-1">{{ t("price_overlay.estimate_needed") }}</div>
      <button class="btn shrink-0" @click="suggestedPrice = true">
        {{ t("price_overlay.estimate_turn_on") }}
      </button>
    </div>
    <ui-checkbox
      class="mb-4"
      :class="{ 'opacity-50': !canSwitch }"
      :disabled="!canSwitch"
      v-model="priceOverlay"
      >{{ t("price_overlay.enabled") }}</ui-checkbox
    >
    <div class="flex items-center mb-4" :class="{ 'mt-6': hasController }">
      <label class="flex-1">{{ t("screen_reading.key") }}</label>
      <div class="relative">
        <!-- In the space that the margin above leaves -->
        <binding-labels class="absolute bottom-full right-0 pb-1" />
        <binding-input v-model="keyButtons">
          <hotkey-input v-model="key" />
        </binding-input>
      </div>
    </div>
    <estimate-note />
    <div class="mb-4 flex h-6 items-center">
      <ui-checkbox class="flex-1" v-model="showButton">{{
        t("screen_reading.show_button")
      }}</ui-checkbox>
      <div v-if="showButton" class="flex gap-px">
        <button
          v-for="side of sides"
          :key="side.label"
          :aria-pressed="buttonOnRight === side.onRight"
          class="px-3 py-1 leading-none"
          :class="[
            buttonOnRight === side.onRight
              ? 'bg-gray-600 text-gray-100'
              : 'bg-gray-900 text-gray-400',
            side.onRight ? 'rounded-r' : 'rounded-l',
          ]"
          @click="buttonOnRight = side.onRight"
        >
          {{ t(side.label) }}
        </button>
      </div>
    </div>
    <ui-checkbox class="mb-1" v-model="alternativePricing">{{
      t("price_overlay.alternative")
    }}</ui-checkbox>
    <div class="mb-4 italic text-gray-500">
      {{ t("price_overlay.alternative_note") }}
    </div>
    <div class="mb-1">{{ t("stash_prices.budget") }}</div>
    <input
      v-model.lazy.number="searchBudget"
      type="number"
      class="rounded bg-gray-900 px-1 block w-16 mb-1 font-poe text-center"
    />
    <div class="italic text-gray-500">{{ t("stash_prices.budget_help") }}</div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { useI18n } from "vue-i18n";
import { clampBudget } from "@/web/stash-prices/reader-settings";
import type { StashPricesWidget } from "@/web/stash-prices/widget";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import BindingInput from "../controller/BindingInput.vue";
import BindingLabels from "../controller/BindingLabels.vue";
import { bindingModel } from "../controller/bindings";
import { useControllerFields } from "../controller/controller-fields";
import EstimateNote from "../price-check/EstimateNote.vue";
import HotkeyInput from "../settings/HotkeyInput.vue";
import type { SettingsPage } from "../settings/menu";
import { configModelValue, configProp, requireWidget } from "../settings/utils";
import ClientLogBox from "./ClientLogBox.vue";
import { priceOverlayModel, suggestedPriceModel } from "./price-overlay";

/** The settings that the stash and the Expedition prices share. */
export default defineComponent({
  name: "price_overlay.name",
  components: {
    UiCheckbox,
    HotkeyInput,
    BindingInput,
    BindingLabels,
    ClientLogBox,
    EstimateNote,
  },
  props: configProp(),
  emits: { "open-page": (page: SettingsPage) => typeof page === "string" },
  setup(props) {
    const { t } = useI18n();
    const stashPrices = computed(() =>
      requireWidget<StashPricesWidget>("stash-prices", props.config),
    );
    const suggestedPrice = suggestedPriceModel(() => props.config);

    return {
      t,
      hasController: useControllerFields(),
      suggestedPrice,
      // Without them it can still be turned off, for a config from before they were needed
      canSwitch: computed(
        () =>
          (props.config.readClientLog && suggestedPrice.value) ||
          props.config.priceOverlay,
      ),
      priceOverlay: priceOverlayModel(() => props.config),
      key: configModelValue(() => props.config.screenReading, "key"),
      keyButtons: configModelValue(
        () => bindingModel(() => props.config.controller, "read-screen"),
        "value",
      ),
      showButton: configModelValue(
        () => props.config.screenReading,
        "showButton",
      ),
      sides: [
        { label: "screen_reading.button_left", onRight: false },
        { label: "screen_reading.button_right", onRight: true },
      ],
      buttonOnRight: configModelValue(
        () => props.config.screenReading,
        "buttonOnRight",
      ),
      alternativePricing: configModelValue(
        () => props.config,
        "alternativePricing",
      ),
      searchBudget: computed({
        get: () => stashPrices.value.searchBudget,
        set: (value: number) => {
          stashPrices.value.searchBudget = clampBudget(value);
        },
      }),
    };
  },
});
</script>
