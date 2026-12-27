<template>
  <div class="max-w-md p-2">
    <client-log-box
      :config="config"
      use="xp"
      @open-general="$emit('open-page', 'general')"
    />
    <div class="text-lg">{{ t(":exp_tracking") }}</div>
    {{ t(":exp_tracking_help_tldr") }}
    <div class="italic text-gray-500 mb-4">
      {{ t(":exp_tracking_help") }}
    </div>

    <div class="italic text-gray-500 mb-4">
      {{ t(":exp_inspire") }}
      <a
        class="text-blue-400 underline"
        href="https://github.com/JusKillmeQik/PoE-Leveling-Guide?tab=readme-ov-file#experience-tracker"
        target="_blank"
        >PoE-Leveling-Guide</a
      >
    </div>

    <ui-checkbox class="mb-2" v-model="showExp">{{
      t(":show_exp")
    }}</ui-checkbox>
    <div class="italic text-gray-500 mb-4">
      {{ t(":exp_astrict") }}
    </div>
  </div>
</template>
<script lang="ts">
import { defineComponent, computed } from "vue";
import { useI18nNs } from "@/web/i18n";
import ClientLogBox from "@/web/screen-reading/ClientLogBox.vue";
import type { SettingsPage } from "@/web/settings/menu";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import {
  configModelValue,
  configProp,
  requireWidget,
} from "../settings/utils.js";
import { XpWidget } from "./widget.js";

export default defineComponent({
  name: "leveling.name",
  components: { ClientLogBox, UiCheckbox },
  props: configProp(),
  emits: { "open-page": (page: SettingsPage) => typeof page === "string" },
  setup(props) {
    const configXpWidget = computed(() =>
      requireWidget<XpWidget>("experience-tracker", props.config),
    );

    const { t } = useI18nNs("leveling");

    return {
      t,
      showExp: configModelValue(() => configXpWidget.value, "showExp"),
    };
  },
});
</script>
