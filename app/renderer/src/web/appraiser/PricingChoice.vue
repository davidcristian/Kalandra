<template>
  <ui-checkbox
    class="mb-1"
    :class="{ 'opacity-50': !canChoose }"
    :disabled="!canChoose"
    v-model="onlyClicks"
    >{{ t("price_overlay.alternative") }}</ui-checkbox
  >
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { useI18n } from "vue-i18n";
import { configProp } from "@/web/settings/utils";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { appraiserWidget } from "./settings";
import { checkSwitchOnMount, isAvailable } from "./use-stash-reader";

/** The choice between prices in the background and only on a click, which is fixed to clicks while the server does not allow the first. */
export default defineComponent({
  components: { UiCheckbox },
  props: configProp(),
  setup(props) {
    const { t } = useI18n();
    checkSwitchOnMount();
    return {
      t,
      canChoose: computed(isAvailable),
      onlyClicks: computed({
        get: () => !isAvailable() || !appraiserWidget(props.config).enabled,
        set: (value: boolean) => {
          appraiserWidget(props.config).enabled = !value;
        },
      }),
    };
  },
});
</script>
