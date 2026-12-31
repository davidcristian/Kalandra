<template>
  <div
    class="mb-4 flex items-center gap-x-4 rounded border border-dashed border-gray-700 bg-gray-900 p-2"
  >
    <div class="flex flex-1 items-baseline gap-x-1 text-gray-600">
      <i class="far fa-square"></i>
      <span>{{ t(":use") }}</span>
    </div>
    <span
      class="shrink-0 rounded-full border border-yellow-700 px-3 text-yellow-500"
      >{{ t(":coming_soon") }}</span
    >
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";

/** Stands in for the setting that shares price checks until sharing opens. Nobody can turn it on. */
export default defineComponent({
  setup() {
    const { t } = useI18nNs("price_sharing");
    return { t };
  },
});
</script>
