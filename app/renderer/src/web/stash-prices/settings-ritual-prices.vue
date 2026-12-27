<template>
  <div class="max-w-md p-2">
    <price-switch :config="config" v-model="enabled">{{
      t(":enabled")
    }}</price-switch>
    <div class="italic text-gray-500">
      {{ t("price_overlay.keep_still") }}
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import PriceSwitch from "@/web/screen-reading/PriceSwitch.vue";
import { configModelValue, configProp } from "../settings/utils";

export default defineComponent({
  name: "ritual_prices.name",
  components: { PriceSwitch },
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("ritual_prices");

    return {
      t,
      enabled: configModelValue(() => props.config, "ritualPrices"),
    };
  },
});
</script>
