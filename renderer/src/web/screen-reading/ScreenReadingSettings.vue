<template>
  <div :class="{ 'w-[33rem]': hasController }">
    <div class="flex items-center mb-1">
      <label class="flex-1">{{ t(":key") }}</label>
      <div class="relative">
        <!-- Beside the line above, which leaves this place free on both pages -->
        <binding-labels class="absolute bottom-full right-0 pb-1" />
        <binding-input v-model="keyButtons">
          <hotkey-input v-model="key" />
        </binding-input>
      </div>
    </div>
    <div class="italic text-gray-500 mb-4">{{ t(":key_help") }}</div>
    <template v-if="SEARCH_ON_CLICK && feature === 'expedition'">
      <div class="flex items-center mb-4">
        <label class="flex-1">{{ t(":search_key") }}</label>
        <binding-input v-model="searchButtons">
          <hotkey-input v-model="searchKey" />
        </binding-input>
      </div>
    </template>
    <ui-checkbox class="mb-4" v-model="hideNote">{{
      t(feature === "stash" ? ":hide_stash_note" : ":hide_remnant_note")
    }}</ui-checkbox>
    <div
      v-if="!hideNote && !config.readClientLog"
      class="italic text-orange-400 mb-4"
    >
      {{ t(":notes_no_log") }}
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
import BindingInput from "../controller/BindingInput.vue";
import BindingLabels from "../controller/BindingLabels.vue";
import { bindingModel, type BindingSlot } from "../controller/bindings";
import { useControllerFields } from "../controller/controller-fields";

/** The hotkeys and controller buttons that read the game window, on the settings page of each feature that uses them. */
export default defineComponent({
  components: { UiCheckbox, HotkeyInput, BindingInput, BindingLabels },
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
    const buttonsOf = (slot: BindingSlot) =>
      configModelValue(
        () => bindingModel(() => props.config.controller, slot),
        "value",
      );

    return {
      t,
      SEARCH_ON_CLICK,
      key: configModelValue(() => props.config.screenReading, "key"),
      hasController: useControllerFields(),
      keyButtons: buttonsOf("read-screen"),
      searchButtons: buttonsOf("search-rewards"),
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
