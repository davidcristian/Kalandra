<template>
  <p v-if="text" role="alert" class="px-4 py-2 text-yellow-400">{{ text }}</p>
</template>

<script setup lang="ts">
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";
import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";
import { settingsDraft } from "./draft";

const { t } = useI18n();

/** The notice while the page shows the default settings in place of the user's, and saves none. */
const text = computed(() => {
  const problem = Host.configProblem.value;
  return problem?.reason === "unreadable"
    ? t("config_unreadable", [problem.file, problem.message])
    : null;
});

// The open copy was made from the defaults, so a save of it would replace the user's settings
watch(text, (now) => {
  if (now === null && settingsDraft.copy.value) settingsDraft.open(AppConfig());
});
</script>
