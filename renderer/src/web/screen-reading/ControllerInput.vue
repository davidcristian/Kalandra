<template>
  <div class="flex gap-x-1">
    <button
      class="flex-1 rounded bg-gray-900 px-1 text-center font-poe"
      :class="{ 'text-red-400': !recording && modelValue.length === 0 }"
      @click="toggle"
    >
      {{ text }}
    </button>
    <button
      v-if="modelValue.length > 0"
      class="rounded bg-gray-900 px-2"
      :title="t('screen_reading.clear_controller')"
      @click="clear"
    >
      <i class="fas fa-times" />
    </button>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, onUnmounted, PropType, ref } from "vue";
import { useI18n } from "vue-i18n";
import { recordPress } from "./controller";
import { controllerText } from "./key-names";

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

    function stop() {
      stopRecording();
      recording.value = false;
    }

    function start() {
      recording.value = true;
      stopRecording = recordPress((buttons) => {
        recording.value = false;
        ctx.emit("update:modelValue", buttons);
      });
    }

    onUnmounted(stop);

    return {
      t,
      recording,
      text: computed(() => {
        if (recording.value) return t("screen_reading.press_controller");
        return props.modelValue.length > 0
          ? controllerText(props.modelValue, t)
          : t("screen_reading.no_controller");
      }),
      toggle() {
        if (recording.value) stop();
        else start();
      },
      clear() {
        stop();
        ctx.emit("update:modelValue", []);
      },
    };
  },
});
</script>
