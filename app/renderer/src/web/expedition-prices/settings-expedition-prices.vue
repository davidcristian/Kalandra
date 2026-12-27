<template>
  <div class="max-w-md p-2">
    <price-switch :config="config" v-model="enabled">{{
      t(":enabled")
    }}</price-switch>
    <template v-if="enabled">
      <screen-note-option :config="config" feature="expedition" />
      <ui-checkbox class="mb-1" v-model="exactGemLevels">{{
        t(":exact_levels")
      }}</ui-checkbox>
      <div class="italic text-gray-500">{{ t(":exact_levels_note") }}</div>
    </template>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import ScreenNoteOption from "@/web/screen-reading/ScreenNoteOption.vue";
import PriceSwitch from "@/web/screen-reading/PriceSwitch.vue";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { configModelValue, configProp, requireWidget } from "../settings/utils";

export default defineComponent({
  name: "expedition_prices.name",
  components: { ScreenNoteOption, PriceSwitch, UiCheckbox },
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("expedition_prices");

    return {
      t,
      enabled: configModelValue(
        () => requireWidget<PriceCheckWidget>("price-check", props.config),
        "expeditionPrices",
      ),
      exactGemLevels: configModelValue(() => props.config, "exactGemLevels"),
    };
  },
});
</script>
