<template>
  <div class="flex gap-x-1">
    <button
      class="flex-1 min-w-0 truncate rounded bg-gray-900 px-1 text-center font-poe"
      :class="{
        'text-red-400': !recording && (modelValue.length === 0 || isDuplicate),
        'ring-1 ring-red-400': isDuplicate,
      }"
      :title="isDuplicate ? t('controller.duplicate') : text"
      @click="toggle"
    >
      {{ text }}
    </button>
    <button
      v-if="modelValue.length > 0"
      class="rounded bg-gray-900 px-2"
      :title="t('controller.clear')"
      @click="clear"
    >
      <i class="fas fa-times" />
    </button>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, onUnmounted, PropType, ref } from "vue";
import { useI18n } from "vue-i18n";
import { isDuplicateButtons } from "@/web/settings/hotkey-conflicts";
import { buttonsText } from "./binding-text";
import { recordPress } from "./buttons";

/** Sets controller buttons: a click, and then the buttons on the controller, together. */
export default defineComponent({
  props: {
    modelValue: {
      type: Array as PropType<number[]>,
      required: true,
    },
  },
  emits: ["update:modelValue"],
  setup(props, ctx) {
    const { t } = useI18n();
    const recording = ref(false);
    let stopRecording = () => {};

    function start() {
      recording.value = true;
      stopRecording = recordPress((buttons) => {
        recording.value = false;
        if (buttons) ctx.emit("update:modelValue", buttons);
      });
    }

    onUnmounted(() => {
      stopRecording();
    });

    return {
      t,
      recording,
      isDuplicate: computed(() => isDuplicateButtons(props.modelValue)),
      text: computed(() => {
        if (recording.value) return t("controller.press");
        return props.modelValue.length > 0
          ? buttonsText(props.modelValue, t)
          : t("controller.not_set");
      }),
      toggle() {
        if (recording.value) stopRecording();
        else start();
      },
      clear() {
        stopRecording();
        ctx.emit("update:modelValue", []);
      },
    };
  },
});
</script>
