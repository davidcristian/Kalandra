<template>
  <div class="mb-4">
    <ui-checkbox class="mb-1" v-model="enabled">{{
      t(":enabled")
    }}</ui-checkbox>
    <div class="italic text-gray-500">{{ t(":enabled_note") }}</div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { configModelValue, configProp, requireWidget } from "../settings/utils";

/** The switch of the Expedition prices, on the price check page of the settings. */
export default defineComponent({
  components: { UiCheckbox },
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("expedition_prices");

    return {
      t,
      enabled: configModelValue(
        () => requireWidget<PriceCheckWidget>("price-check", props.config),
        "expeditionPrices",
      ),
    };
  },
});
</script>
