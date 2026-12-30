<template>
  <div>
    <template v-if="isOn">
      <div class="mb-4">
        <div class="mb-1">{{ t(":tab_name") }}</div>
        <input
          v-model.trim="tabName"
          class="rounded bg-gray-900 px-1 block w-full mb-1 font-poe"
        />
        <div v-if="!hasAccountName" class="text-orange-400">
          {{ t(":status_no_account") }}
        </div>
      </div>
      <div v-for="field of numbers" :key="field.label" class="mb-4">
        <div class="flex items-center">
          <label class="flex-1">{{ t(field.label) }}</label>
          <input
            v-model.lazy.number="field.model.value"
            type="number"
            class="rounded bg-gray-900 px-1 block w-16 font-poe text-center"
          />
        </div>
        <div v-if="field.note" class="mt-1 italic text-gray-500">
          {{ t(field.note) }}
        </div>
      </div>
      <template v-if="!hasPicture">
        <ui-checkbox class="mb-4" v-model="quadTab">{{
          t(":quad_tab")
        }}</ui-checkbox>
        <ui-checkbox class="mb-4" v-model="folderTab">{{
          t(":folder_tab")
        }}</ui-checkbox>
        <ui-checkbox class="mb-4" v-model="controllerLayout">{{
          t(":controller_layout")
        }}</ui-checkbox>
      </template>
    </template>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, onMounted } from "vue";
import { useI18nNs } from "@/web/i18n";
import { canCapture } from "@/web/screen-reading/can-capture";
import { configModelValue, configProp } from "@/web/settings/utils";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import {
  clampBudget,
  clampInterval,
  clampMaxItems,
  clampPace,
} from "./reader-settings";
import { appraiserWidget } from "./settings";
import { isAvailable, useServerSwitch } from "./use-stash-reader";

/** The settings of the tab that the appraiser reads, on the page of the stash prices. */
export default defineComponent({
  components: { UiCheckbox },
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("appraiser");
    const widget = () => appraiserWidget(props.config);
    onMounted(() => {
      // The settings can be in a window of their own, which has no answer yet
      if (!isAvailable()) void useServerSwitch().check(); // logs its own failure
    });
    const limited = (
      key: "intervalMinutes" | "maxItems" | "searchPace" | "searchBudget",
      clamp: (value: number) => number,
    ) =>
      computed({
        get: () => widget()[key],
        set: (value: number) => {
          widget()[key] = clamp(value);
        },
      });

    return {
      t,
      isOn: computed(() => isAvailable() && widget().enabled),
      tabName: configModelValue(widget, "tabName"),
      numbers: [
        {
          label: ":interval",
          model: limited("intervalMinutes", clampInterval),
        },
        { label: ":max_items", model: limited("maxItems", clampMaxItems) },
        {
          label: ":pace",
          note: ":pace_note",
          model: limited("searchPace", clampPace),
        },
        { label: ":budget", model: limited("searchBudget", clampBudget) },
      ],
      quadTab: configModelValue(widget, "quadTab"),
      folderTab: configModelValue(widget, "folderTab"),
      controllerLayout: configModelValue(widget, "controllerLayout"),
      hasPicture: canCapture(),
      hasAccountName: computed(() => props.config.accountName.trim() !== ""),
    };
  },
});
</script>
