<template>
  <div class="mb-4">
    <ui-checkbox
      :class="{ 'opacity-50': !canChange }"
      :disabled="!canChange"
      :model-value="state?.isOn ?? false"
      @update:model-value="toggle"
      >{{ t(":use") }}</ui-checkbox
    >
    <div :class="{ 'opacity-50': !isSignedIn }">
      <div class="italic text-gray-500">{{ t(":note") }}</div>
      <div class="mt-2 rounded bg-gray-900 p-2">
        <div>{{ state?.agreement.text ?? t(":agreement") }}</div>
        <div v-if="state" class="mt-2">
          <a class="border-b" :href="state.privacyPolicy" target="_blank">{{
            t(":privacy")
          }}</a>
        </div>
      </div>
    </div>
    <div v-if="problem" class="mt-1">{{ t(PROBLEMS[problem]) }}</div>
    <button class="btn mt-2" @click="toggleExample">
      {{ t(example === null ? ":show_example" : ":hide_example") }}
    </button>
    <pre
      v-if="example !== null"
      class="mt-2 max-h-64 overflow-auto rounded bg-gray-900 p-2 text-xs"
      >{{ example }}</pre
    >
  </div>
</template>

<script lang="ts">
import { defineComponent, ref } from "vue";
import { useI18nNs } from "@/web/i18n";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { type Problem, usePriceSharing } from "./use-price-sharing";

const PROBLEMS: Record<Problem, string> = {
  "failed": ":failed",
  "refused": ":refused",
  "closed": ":closed",
  "role": ":role",
  "new-account": ":new_account",
};

/** The setting that shares price checks with Kalandra. Ticking it is the yes to the text below it, and needs a sign-in. */
export default defineComponent({
  components: { UiCheckbox },
  setup() {
    const { t } = useI18nNs("price_sharing");
    const example = ref<string | null>(null);
    return {
      t,
      ...usePriceSharing(),
      PROBLEMS,
      example,
      async toggleExample() {
        if (example.value !== null) {
          example.value = null;
          return;
        }
        const { default: sample } = await import("./example.json");
        example.value = JSON.stringify(sample, null, 2);
      },
    };
  },
});
</script>
