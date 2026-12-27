<template>
  <div
    v-if="problem"
    class="mb-4 flex items-center gap-x-4 rounded bg-gray-900 p-2"
  >
    <div class="flex-1">{{ t(TEXT[problem].text) }}</div>
    <button class="btn shrink-0" @click="solve">
      {{ t(TEXT[problem].button) }}
    </button>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { useI18nNs } from "@/web/i18n";
import { configModelValue, configProp } from "../settings/utils";

const TEXT = {
  "not-allowed": { text: ":log_needed", button: ":log_allow" },
  "not-found": { text: ":log_not_found", button: ":log_open_general" },
  "outdated": { text: ":log_outdated", button: ":log_open_general" },
};

/** The box that says what the price overlay needs to read the game's log, or nothing while it reads it. */
export default defineComponent({
  props: configProp(),
  emits: ["open-general"],
  setup(props, { emit }) {
    const { t } = useI18nNs("price_overlay");
    const isAllowed = configModelValue(() => props.config, "readClientLog");
    const problem = computed<keyof typeof TEXT | null>(() => {
      if (!isAllowed.value) return "not-allowed";
      // main looks for the file only once the setting is saved
      return AppConfig().readClientLog ? Host.logProblem.value : null;
    });
    return {
      t,
      TEXT,
      problem,
      solve() {
        if (problem.value === "not-allowed") isAllowed.value = true;
        else emit("open-general");
      },
    };
  },
});
</script>
