<template>
  <input
    @keyup.prevent.stop="handleKeyup"
    @keydown.prevent="handleKeydown"
    @blur="reset"
    :placeholder="held || modelValue || t('settings.no_key')"
    :title="hint && t(hint)"
    :class="{
      'placeholder-red-400': !modelValue || hint,
      'ring-1 ring-red-400': hint,
    }"
    class="rounded bg-gray-900 px-1 text-center font-poe"
  />
</template>

<script lang="ts">
import { computed, defineComponent, PropType } from "vue";
import { useI18n } from "vue-i18n";
import { hotkeyHint } from "./hotkey-conflicts";
import { createHotkeyRecorder } from "./hotkey-recorder";

export default defineComponent({
  emits: ["update:modelValue"],
  props: {
    modelValue: {
      type: String as PropType<string | null>,
      default: null,
    },
    noModKeys: {
      type: Boolean,
      default: false,
    },
    required: {
      type: Boolean,
      default: false,
    },
    shortcut: {
      type: String as PropType<string | null>,
      default: undefined,
    },
  },
  setup(props, ctx) {
    const { t } = useI18n();
    const { shown, keydown, keyup, reset } = createHotkeyRecorder((hotkey) => {
      if (hotkey.endsWith("Backspace")) {
        if (!props.required) ctx.emit("update:modelValue", null);
        return;
      }
      // Windows reserves F12 for a debugger, and the RegisterHotKey docs say not to make it a hotkey:
      // https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-registerhotkey
      if (hotkey.includes("F12")) return;
      if (props.noModKeys && hotkey.includes("+")) return;
      ctx.emit("update:modelValue", hotkey);
    });

    return {
      t,
      hint: computed(() => hotkeyHint(props.modelValue, props.shortcut)),
      held: computed(() => (props.noModKeys ? null : shown.value)),
      handleKeydown: keydown,
      handleKeyup: keyup,
      reset,
    };
  },
});
</script>
