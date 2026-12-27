<template>
  <div class="mb-4 flex items-center gap-x-4 rounded bg-gray-900 p-2">
    <i class="fas fa-circle-exclamation text-yellow-500"></i>
    <div class="flex-1">{{ t(":estimate_warning") }}</div>
    <a class="btn shrink-0" :href="reportUrl" target="_blank">{{
      t(":report_estimate")
    }}</a>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { Host } from "@/web/background/IPC";
import { useI18nNs } from "@/web/i18n";

const FORM =
  "https://github.com/davidcristian/Kalandra/issues/new?template=wrong-estimate.yml";

/** The box that says how far to trust the estimated value, and opens the issue form for a wrong one. */
export default defineComponent({
  setup() {
    const { t } = useI18nNs("price_check");
    return {
      t,
      // GitHub fills in the form's field of that id
      reportUrl: computed(() => `${FORM}&version=${Host.version.value}`),
    };
  },
});
</script>
