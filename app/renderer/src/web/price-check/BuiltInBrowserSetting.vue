<template>
  <div class="mb-4" :class="{ 'p-2 bg-orange-600 rounded': builtinBrowser }">
    <ui-checkbox v-model="builtinBrowser">{{
      t(":enable_browser")
    }}</ui-checkbox>
    <div v-if="builtinBrowser" class="mt-1">
      {{ t(":builtin_browser_warning") }}
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { configModelValue, configProp, requireWidget } from "../settings/utils";

/** The switch of the browser in the overlay, whose sign-in the app can read, with a warning that says so. */
export default defineComponent({
  components: { UiCheckbox },
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("price_check");
    return {
      t,
      builtinBrowser: configModelValue(
        () => requireWidget<PriceCheckWidget>("price-check", props.config),
        "builtinBrowser",
      ),
    };
  },
});
</script>
