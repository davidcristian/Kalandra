<template>
  <div class="flex">
    <label class="flex-1"
      >{{ label }}
      <span v-if="schema.required" :class="$style.required">*</span></label
    >
    <BindingInput v-model="buttons">
      <HotkeyInput
        v-if="'value' in schema.config"
        v-model="schema.config.value"
        :required="schema.required"
      />
      <HotkeyInput
        v-else-if="splitManaged !== undefined"
        :model-value="schema.config.nonModKey.value"
        :shortcut="splitShortcut"
        :required="schema.required"
      />
      <div
        v-else
        :class="[
          $style.splitKey,
          { [$style.unset]: !schema.config.modKey.value },
        ]"
      >
        <button
          :class="{ [$style.active]: schema.config.modKey.value === 'Ctrl' }"
          @click="schema.config.modKey.value = 'Ctrl'"
        >
          Ctrl
        </button>
        <button
          :class="{ [$style.active]: schema.config.modKey.value === 'Alt' }"
          @click="schema.config.modKey.value = 'Alt'"
        >
          Alt
        </button>
        <span>+</span>
        <HotkeyInput
          v-model="schema.config.nonModKey.value"
          class="w-20"
          :required="schema.required"
          :shortcut="`${schema.config.modKey.value} + ${schema.config.nonModKey.value}`"
          no-mod-keys
        />
      </div>
    </BindingInput>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import HotkeyInput from "../settings/HotkeyInput.vue";
import BindingInput from "../controller/BindingInput.vue";
import { desktopBinding } from "./hotkey-conflicts";

export interface HotkeySchema {
  /** A list of keys labels a hotkey that several features share, as their names joined by " / ". */
  readonly translationKey: string | readonly string[];
  readonly config:
    | { value: string | null }
    | {
        readonly modKey: { value: string | null };
        readonly nonModKey: { value: string | null };
      };
  readonly required?: boolean;
  /** The controller buttons of the hotkey. */
  readonly buttons: { value: number[] | undefined };
}

const props = defineProps<{
  schema: HotkeySchema;
}>();

const { t } = useI18n();

const buttons = computed({
  get: () => props.schema.buttons.value,
  set: (value) => {
    props.schema.buttons.value = value;
  },
});

const label = computed(() =>
  [props.schema.translationKey]
    .flat()
    .map((key) => t(key))
    .join(" / "),
);

const splitShortcut = computed(() => {
  if ("value" in props.schema.config) return null;
  const { modKey, nonModKey } = props.schema.config;
  if (!modKey.value || !nonModKey.value) return null;
  return `${modKey.value} + ${nonModKey.value}`;
});

const splitManaged = computed(() => {
  if ("value" in props.schema.config) return undefined;
  return desktopBinding(
    props.schema.config.nonModKey.value,
    splitShortcut.value,
  );
});
</script>

<style lang="postcss" module>
.required {
  font-size: theme("fontSize.lg");
  line-height: 1;
  color: theme("colors.red.500");
}

.splitKey {
  display: flex;
  gap: theme("spacing.1");
  color: theme("colors.gray.100");

  &.unset {
    color: theme("colors.red.400");
  }

  & > button {
    border-radius: theme("borderRadius.DEFAULT");
    padding: 0 theme("spacing.1");
    background: theme("colors.gray.900");
    border: theme("borderWidth.DEFAULT") solid transparent;
    line-height: 1;

    &.active {
      border-color: currentColor;
    }
  }

  & > span {
    flex: 1;
    text-align: center;
  }
}
</style>
