<template>
  <div class="max-w-md p-2">
    <ui-checkbox v-model="enabled">{{ t(":enabled") }}</ui-checkbox>
    <div class="mt-1 italic text-gray-500">
      {{ t("price_overlay.keep_still") }}
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { configModelValue, configProp } from "../settings/utils";

export default defineComponent({
  name: "ritual_prices.name",
  components: { UiCheckbox },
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
