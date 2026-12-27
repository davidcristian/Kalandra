<template>
  <div class="mb-4 flex flex-col gap-1">
    <div class="flex items-center">
      <label class="flex-1">{{ t("price_check.default_listing") }}</label>
      <select v-model="listingType" class="p-1 rounded bg-gray-700 w-40">
        <option
          v-for="type of listingTypes"
          :key="type.label"
          :value="type.value"
        >
          {{ t(type.label) }}
        </option>
      </select>
    </div>
    <div class="flex items-center">
      <label class="flex-1">{{ t("price_check.default_currency") }}</label>
      <select v-model="defaultCurrency" class="p-1 rounded bg-gray-700 w-40">
        <option
          v-for="currency of buyoutCurrencies"
          :key="currency.label"
          :value="currency.value"
        >
          {{ t(currency.label) }}
        </option>
      </select>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { useI18n } from "vue-i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import { configModelValue, configProp, requireWidget } from "../settings/utils";
import { BUYOUT_CURRENCIES, LISTING_TYPES } from "./search-defaults";

export default defineComponent({
  props: configProp(),
  setup(props) {
    const widget = () =>
      requireWidget<PriceCheckWidget>("price-check", props.config);

    return {
      t: useI18n().t,
      listingTypes: LISTING_TYPES,
      buyoutCurrencies: BUYOUT_CURRENCIES,
      listingType: configModelValue(widget, "listingType"),
      defaultCurrency: configModelValue(widget, "defaultCurrency"),
    };
  },
});
</script>
