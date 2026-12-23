<template>
  <div class="flex gap-x-2">
    <div class="w-48 flex flex-col"><slot /></div>
    <controller-input
      v-if="isOn"
      class="w-36"
      :model-value="modelValue ?? []"
      @update:model-value="$emit('update:modelValue', $event)"
    />
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import ControllerInput from "./ControllerInput.vue";
import { useControllerFields } from "./controller-fields";

/** A hotkey field, in the slot, with the field of its controller buttons beside it while the setting is on. */
export default defineComponent({
  components: { ControllerInput },
  props: {
    modelValue: {
      type: Array as PropType<number[]>,
      default: undefined,
    },
  },
  emits: ["update:modelValue"],
  setup() {
    return { isOn: useControllerFields() };
  },
});
</script>
