<template>
  <pre class="bg-gray-900 rounded m-4 overflow-x-hidden p-2">{{ shown }}</pre>
</template>

<script setup lang="ts">
import { computed } from "vue";

/** The most characters of the text that the window draws. */
const LONGEST_SHOWN = 2_000;

const props = defineProps<{ text: string }>();

const shown = computed(() =>
  props.text.length > LONGEST_SHOWN
    ? `${props.text.slice(0, LONGEST_SHOWN)}…`
    : props.text,
);
</script>
