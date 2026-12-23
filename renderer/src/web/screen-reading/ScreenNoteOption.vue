<template>
  <div>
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
import { useI18nNs } from "@/web/i18n";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { configModelValue } from "../settings/utils";

/** The switch of the note that names the hotkey, beside the other settings of the feature it is for. */
export default defineComponent({
  components: { UiCheckbox },
  props: {
    config: {
      type: Object as PropType<Config>,
      required: true,
    },
    feature: {
      type: String as PropType<"stash" | "expedition">,
      required: true,
    },
  },
  setup(props) {
    const { t } = useI18nNs("screen_reading");

    return {
      t,
      hideNote: configModelValue(
        () => props.config.screenReading,
        props.feature === "stash" ? "hideStashNote" : "hideRemnantNote",
      ),
    };
  },
});
</script>
