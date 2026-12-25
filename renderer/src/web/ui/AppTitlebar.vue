<template>
  <div :class="$style.titlebar">
    <slot />
    <button v-if="onClick" @click="onClick" class="truncate">
      {{ title }}
    </button>
    <span v-else class="truncate px-2 pt-px">{{ title }}</span>
    <button
      v-if="closable"
      @click.stop="emit('close')"
      tabindex="-1"
      :class="[$style.button, $style.close]"
      :title="t('app.close')"
    >
      <i class="fas fa-window-close"></i>
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

withDefaults(
  defineProps<{
    title?: string;
    /** Without a listener for it, the title is plain text. */
    onClick?: () => void;
    closable?: boolean;
  }>(),
  { title: undefined, onClick: undefined, closable: true },
);

const emit = defineEmits<{
  (e: "close"): void;
}>();

const { t } = useI18n();
</script>

<style lang="postcss" module>
.titlebar {
  @apply bg-gray-900 text-gray-600;
  display: flex;
  justify-content: space-between;
  align-items: center;
  height: 1.5rem;
  line-height: 1.5rem;

  button {
    @apply px-2 pt-px;

    &:hover {
      @apply text-gray-400;
      background: linear-gradient(
        to top,
        theme("colors.gray.900"),
        theme("colors.gray.700")
      );
    }

    &.close:hover {
      @apply text-red-200;
      background: theme("colors.red.500");
    }
  }
}
</style>
