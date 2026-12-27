<template>
  <div v-if="isOn" class="flex justify-end gap-x-2 text-center text-gray-500">
    <div class="w-48">{{ t("controller.keyboard") }}</div>
    <div class="w-36">{{ t("controller.controller") }}</div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { useI18n } from "vue-i18n";
import { useControllerFields } from "./controller-fields";

/** The labels above the two columns of hotkey fields, while the controller's column shows. */
export default defineComponent({
  setup() {
    const { t } = useI18n();
    return { t, isOn: useControllerFields() };
  },
});
</script>
