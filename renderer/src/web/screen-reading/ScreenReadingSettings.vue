<template>
  <div>
    <div class="flex items-center mb-1">
      <label class="flex-1">{{ t(":key") }}</label>
      <hotkey-input v-model="key" class="w-48" />
    </div>
    <div class="italic text-gray-500 mb-4">{{ t(":key_help") }}</div>
    <div class="flex items-center mb-1">
      <label class="flex-1">{{ t(":controller") }}</label>
      <controller-input v-model="controllerButtons" class="w-48" />
    </div>
    <div class="italic text-gray-500 mb-4">{{ t(":controller_help") }}</div>
    <template v-if="SEARCH_ON_CLICK && feature === 'expedition'">
      <div class="flex items-center mb-1">
        <label class="flex-1">{{ t(":search_key") }}</label>
        <hotkey-input v-model="searchKey" class="w-48" />
      </div>
      <div class="italic text-gray-500 mb-4">{{ t(":search_key_help") }}</div>
    </template>
    <ui-checkbox class="mb-1" v-model="hideNote">{{
      t(feature === "stash" ? ":hide_stash_note" : ":hide_remnant_note")
    }}</ui-checkbox>
    <div class="italic text-gray-500 mb-4">
      {{ t(feature === "stash" ? ":stash_note_help" : ":remnant_note_help") }}
      <span v-if="!hideNote && !config.readClientLog" class="text-orange-400">{{
        t(":notes_no_log")
      }}</span>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import type { Config } from "@/web/Config";
import { SEARCH_ON_CLICK } from "@/web/expedition-prices/search-mode";
import { useI18nNs } from "@/web/i18n";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import HotkeyInput from "../settings/HotkeyInput.vue";
import { configModelValue } from "../settings/utils";
import ControllerInput from "./ControllerInput.vue";

/** The hotkeys and controller buttons that read the game window, on the settings page of each feature that uses them. */
export default defineComponent({
  components: { UiCheckbox, HotkeyInput, ControllerInput },
  props: {
    config: {
      type: Object as PropType<Config>,
      required: true,
    },
    /** The feature whose settings page this is on. */
    feature: {
      type: String as PropType<"stash" | "expedition">,
      required: true,
    },
  },
  setup(props) {
    const { t } = useI18nNs("screen_reading");

    return {
      t,
      SEARCH_ON_CLICK,
      key: configModelValue(() => props.config.screenReading, "key"),
      controllerButtons: configModelValue(
        () => props.config.screenReading,
        "controllerButtons",
      ),
      searchKey: configModelValue(
        () => props.config.screenReading,
        "searchKey",
      ),
      hideNote: configModelValue(
        () => props.config.screenReading,
        props.feature === "stash" ? "hideStashNote" : "hideRemnantNote",
      ),
    };
  },
});
</script>
