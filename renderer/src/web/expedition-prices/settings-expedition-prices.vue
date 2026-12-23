<template>
  <div class="max-w-md p-2">
    <ui-checkbox class="mb-1" v-model="enabled">{{
      t(":enabled")
    }}</ui-checkbox>
    <div class="italic text-gray-500 mb-4">{{ t(":enabled_note") }}</div>
    <screen-note-option v-if="enabled" :config="config" feature="expedition" />
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import ScreenNoteOption from "@/web/screen-reading/ScreenNoteOption.vue";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { configModelValue, configProp, requireWidget } from "../settings/utils";

export default defineComponent({
  name: "expedition_prices.name",
  components: { ScreenNoteOption, UiCheckbox },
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
