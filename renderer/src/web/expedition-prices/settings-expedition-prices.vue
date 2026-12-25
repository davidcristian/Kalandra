<template>
  <div class="max-w-md p-2">
    <price-switch :config="config" v-model="enabled">{{
      t(":enabled")
    }}</price-switch>
    <screen-note-option v-if="enabled" :config="config" feature="expedition" />
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import ScreenNoteOption from "@/web/screen-reading/ScreenNoteOption.vue";
import PriceSwitch from "@/web/screen-reading/PriceSwitch.vue";
import { configModelValue, configProp, requireWidget } from "../settings/utils";

export default defineComponent({
  name: "expedition_prices.name",
  components: { ScreenNoteOption, PriceSwitch },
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
