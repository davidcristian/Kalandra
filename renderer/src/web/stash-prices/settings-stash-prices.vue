<template>
  <div class="max-w-md p-2">
    <stash-prices-option :config="config" />
    <template v-if="!onlyClicked">
      <div class="mb-4">
        <div class="mb-1">{{ t(":tab_name") }}</div>
        <input
          v-model.trim="tabName"
          class="rounded bg-gray-900 px-1 block w-full mb-1 font-poe"
        />
        <div class="italic text-gray-500">{{ t(":tab_help") }}</div>
        <div v-if="!hasAccountName" class="text-orange-400">
          {{ t(":no_account") }}
        </div>
      </div>
      <div class="mb-4">
        <div class="flex items-center">
          <label class="flex-1">{{ t(":interval") }}</label>
          <input
            v-model.lazy.number="intervalMinutes"
            type="number"
            class="rounded bg-gray-900 px-1 block w-16 font-poe text-center"
          />
          <span class="ml-2">{{ t(":minutes") }}</span>
        </div>
        <div v-if="!config.readClientLog" class="italic text-orange-400">
          {{ t(":interval_no_log") }}
        </div>
      </div>
      <div class="mb-4">
        <div class="flex items-center">
          <label class="flex-1">{{ t(":max_items") }}</label>
          <input
            v-model.lazy.number="maxItems"
            type="number"
            class="rounded bg-gray-900 px-1 block w-16 font-poe text-center"
          />
        </div>
        <div class="italic text-gray-500">
          <div>{{ t(":max_items_time") }}</div>
          <div>{{ t(":max_items_regular") }}</div>
          <div>{{ t(":max_items_quad") }}</div>
          <div>{{ t(":max_items_none") }}</div>
        </div>
      </div>
      <div class="mb-4">
        <div class="flex items-center">
          <label class="flex-1">{{ t(":budget") }}</label>
          <input
            v-model.lazy.number="searchBudget"
            type="number"
            class="rounded bg-gray-900 px-1 block w-16 font-poe text-center"
          />
        </div>
        <div class="italic text-gray-500">{{ t(":budget_help") }}</div>
      </div>
    </template>
    <highlight-settings :widget="widget" />
    <screen-note-option :config="config" feature="stash" />
    <detection-settings :widget="widget" />
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import DetectionSettings from "./DetectionSettings.vue";
import HighlightSettings from "./HighlightSettings.vue";
import { usesPicture } from "./picture-mode";
import ScreenNoteOption from "../screen-reading/ScreenNoteOption.vue";
import StashPricesOption from "./StashPricesOption.vue";
import { configModelValue, configProp, requireWidget } from "../settings/utils";
import { clampBudget, clampInterval, clampMaxItems } from "./reader-settings";
import type { StashPricesWidget } from "./widget";

export default defineComponent({
  name: "stash_prices.name",
  components: {
    ScreenNoteOption,
    DetectionSettings,
    HighlightSettings,
    StashPricesOption,
  },
  props: configProp<StashPricesWidget>(),
  setup(props) {
    const { t } = useI18nNs("stash_prices");
    const widget = computed(() =>
      requireWidget<StashPricesWidget>("stash-prices", props.config),
    );

    return {
      t,
      widget,
      tabName: configModelValue(() => widget.value, "tabName"),
      intervalMinutes: computed({
        get: () => widget.value.intervalMinutes,
        set: (value: number) => {
          widget.value.intervalMinutes = clampInterval(value);
        },
      }),
      maxItems: computed({
        get: () => widget.value.maxItems,
        set: (value: number) => {
          widget.value.maxItems = clampMaxItems(value);
        },
      }),
      searchBudget: computed({
        get: () => widget.value.searchBudget,
        set: (value: number) => {
          widget.value.searchBudget = clampBudget(value);
        },
      }),
      // These need no tab of the trade site
      onlyClicked: computed(() => usesPicture(props.config)),
      hasAccountName: computed(() => props.config.accountName.trim() !== ""),
    };
  },
});
</script>
