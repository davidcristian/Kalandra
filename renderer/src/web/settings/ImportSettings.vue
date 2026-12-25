<template>
  <div v-if="state !== 'none'" class="mb-4 flex items-center gap-x-3">
    <button
      @click="load"
      :disabled="state === 'loading'"
      class="px-3 py-1 bg-gray-700 rounded shrink-0"
    >
      {{ t("settings.import_ee2") }}
    </button>
    <span v-if="state === 'loaded'" class="text-green-500">{{
      t("settings.import_loaded")
    }}</span>
    <span v-if="state === 'failed'" class="text-red-400">{{
      t("settings.import_failed")
    }}</span>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useSettingsImport } from "./import-settings";

const { t } = useI18n();
const { state, look, load } = useSettingsImport();
onMounted(look);
</script>
