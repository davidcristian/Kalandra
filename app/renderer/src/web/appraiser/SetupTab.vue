<template>
  <div>
    <div class="mb-2">{{ t(":tab_what") }}</div>
    <div class="mb-2">{{ t(":tab_gems") }}</div>
    <div class="mb-1">{{ t("appraiser.tab_name") }}</div>
    <input
      v-model.trim="tabName"
      class="mb-2 block w-full rounded bg-gray-900 px-1 font-poe"
    />
    <div class="mb-2 text-gray-500">{{ t(":tab_rules") }}</div>
    <div v-if="missing" class="mb-2 text-orange-400">{{ t(missing) }}</div>
    <div v-else-if="isStarted" class="mb-2 text-green-500">
      {{ t(":tab_started", { tab: tabName }) }}
    </div>
    <button v-if="!isStarted" class="btn" :disabled="!!missing" @click="start">
      {{ t(":tab_start") }}
    </button>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import { overlayPrices } from "@/web/screen-reading/price-overlay";
import { configModelValue, configProp } from "@/web/settings/utils";
import { appraiserWidget } from "./settings";
import { isTabStarted, startTab } from "./setup";
import { checkSwitchOnMount, isAvailable } from "./use-stash-reader";

/** The last step of the guided setup, which starts the appraiser of the user's tab. */
export default defineComponent({
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("setup");
    checkSwitchOnMount();
    const tabName = configModelValue(
      () => appraiserWidget(props.config),
      "tabName",
    );

    return {
      t,
      tabName,
      isStarted: computed(() => isTabStarted(props.config)),
      /** What the tab still needs, or null. */
      missing: computed(() => {
        if (!overlayPrices(props.config).stash) return ":tab_needs_overlay";
        if (!props.config.accountName.includes("#"))
          return ":tab_needs_account";
        if (tabName.value === "") return ":tab_needs_name";
        return isAvailable() ? null : "appraiser.status_switched_off";
      }),
      start() {
        startTab(props.config);
      },
    };
  },
});
</script>
