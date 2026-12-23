<template>
  <div class="mt-1" :class="{ 'text-gray-500': !state.open }" :title="gridText">
    {{ text }}
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { AppConfig } from "@/web/Config";
import { useI18nNs } from "@/web/i18n";
import { readKeyText } from "@/web/screen-reading/key-names";
import { useStashDetector } from "./use-stash-detector";

export default defineComponent({
  setup() {
    const { t } = useI18nNs("stash_prices");
    const { state } = useStashDetector();

    return {
      state,
      text: computed(() => {
        const key = readKeyText(AppConfig().screenReading, t);
        if (key === "") return t(":marks_no_key");
        return t(state.open ? ":marks_shown" : ":marks_hidden", { key });
      }),
      // In pixels of the game window, as a screenshot measures them
      gridText: computed(() => {
        const scale = window.devicePixelRatio;
        const round = (value: number) => Math.round(value * scale * 10) / 10;
        return t(":grid_at", {
          left: round(state.grid.left),
          top: round(state.grid.top),
          cell: round(state.grid.cell),
        });
      }),
    };
  },
});
</script>
