<template>
  <input
    @keyup.prevent.stop="handleKeyup"
    @keydown.prevent="handleKeydown"
    @blur="reset"
    :readonly="isDesktopManaged"
    :placeholder="
      isDesktopManaged
        ? displayValue || t('settings.no_key')
        : held || modelValue || t('settings.no_key')
    "
    :title="tooltip"
    :class="{
      'placeholder-red-400': !displayValue || hint,
      'ring-1 ring-red-400': hint,
      'cursor-not-allowed opacity-80': isDesktopManaged,
    }"
    class="rounded bg-gray-900 px-1 text-center font-poe"
  />
</template>

<script lang="ts">
import { computed, defineComponent, PropType } from "vue";
import { useI18n } from "vue-i18n";
import { desktopBinding, hotkeyHint } from "./hotkey-conflicts";
import { createHotkeyRecorder, type KeyEvent } from "./hotkey-recorder";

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
    const managedBinding = computed(() =>
      desktopBinding(props.modelValue, props.shortcut),
    );
    const isDesktopManaged = computed(() => managedBinding.value !== undefined);
    const displayValue = computed(() =>
      isDesktopManaged.value ? managedBinding.value : props.modelValue,
    );
    const hint = computed(() => hotkeyHint(props.modelValue, props.shortcut));
    const tooltip = computed(() => {
      if (hint.value) return t(hint.value);
      if (isDesktopManaged.value)
        return t("settings.hotkey_managed_by_desktop");
      return undefined;
    });
    const { shown, keydown, keyup, reset } = createHotkeyRecorder((hotkey) => {
      if (isDesktopManaged.value) return;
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
      hint,
      isDesktopManaged,
      displayValue,
      tooltip,
      held: computed(() => (props.noModKeys ? null : shown.value)),
      handleKeydown(e: KeyEvent) {
        if (!isDesktopManaged.value) keydown(e);
      },
      handleKeyup(e: KeyEvent) {
        if (!isDesktopManaged.value) keyup(e);
      },
      reset,
    };
  },
});
</script>
