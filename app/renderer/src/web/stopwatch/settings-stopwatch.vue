<template>
  <div
    class="flex flex-col gap-4 p-2"
    :class="hasController ? 'max-w-xl' : 'max-w-md'"
  >
    <HotkeysGeneric :hotkeys="hotkeys" />
  </div>
</template>

<script lang="ts">
export default {
  name: "stopwatch.name",
};
</script>

<script setup lang="ts">
import { computed } from "vue";
import { configProp, _configModelValue } from "../settings/utils.js";
import type { StopwatchWidget } from "@/web/overlay/interfaces";

import { useControllerFields } from "../controller/controller-fields";
import HotkeysGeneric, { HotkeySchema } from "../settings/HotkeysGeneric.vue";

const props = defineProps(configProp<StopwatchWidget>());

const hasController = useControllerFields();

const hotkeys = computed<HotkeySchema[]>(() => [
  {
    translationKey: "stopwatch.toggle_key",
    config: _configModelValue(props.configWidget, "toggleKey"),
    buttons: _configModelValue(props.configWidget, "toggleButtons"),
  },
  {
    translationKey: "stopwatch.reset_key",
    config: _configModelValue(props.configWidget, "resetKey"),
    buttons: _configModelValue(props.configWidget, "resetButtons"),
  },
]);
</script>
