<template>
  <div class="mb-4">
    <ui-checkbox
      :class="{ 'opacity-50': !isUsable }"
      :disabled="!isUsable"
      v-model="value"
      ><slot
    /></ui-checkbox>
    <div v-if="reason" class="mt-1 text-orange-400">{{ reason }}</div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, PropType } from "vue";
import { useI18nNs } from "@/web/i18n";
import type { Config } from "@/web/Config";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";

/** The switch of the stash, the Expedition or the Ritual prices, which needs the price overlay on. */
export default defineComponent({
  components: { UiCheckbox },
  props: {
    config: { type: Object as PropType<Config>, required: true },
    modelValue: { type: Boolean, required: true },
    /** What else the prices need and do not have. */
    missing: { type: String, default: "" },
  },
  emits: {
    "update:modelValue": (value: boolean) => typeof value === "boolean",
  },
  setup(props, { emit }) {
    const { t } = useI18nNs("price_overlay");
    const reason = computed(() =>
      props.config.priceOverlay ? props.missing : t(":needs_switch"),
    );

    return {
      reason,
      isUsable: computed(() => reason.value === ""),
      value: computed({
        get: () => props.modelValue,
        set: (value: boolean) => {
          emit("update:modelValue", value);
        },
      }),
    };
  },
});
</script>
