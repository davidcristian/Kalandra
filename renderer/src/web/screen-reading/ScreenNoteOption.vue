<template>
  <div>
    <ui-checkbox class="mb-4" v-model="showNote">{{
      t(feature === "stash" ? ":stash_reminder" : ":remnant_reminder")
    }}</ui-checkbox>
    <div
      v-if="showNote && !config.readClientLog"
      class="italic text-orange-400 mb-4"
    >
      {{ t(":notes_no_log") }}
    </div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, PropType } from "vue";
import type { Config } from "@/web/Config";
import { useI18nNs } from "@/web/i18n";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";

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
    const hidden =
      props.feature === "stash" ? "hideStashNote" : "hideRemnantNote";

    return {
      t,
      showNote: computed({
        get: () => !props.config.screenReading[hidden],
        set: (value: boolean) => {
          props.config.screenReading[hidden] = !value;
        },
      }),
    };
  },
});
</script>
