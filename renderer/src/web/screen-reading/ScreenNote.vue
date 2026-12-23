<template>
  <div v-if="note" :class="$style.note">
    <i class="fas fa-eye mr-2 text-yellow-300" />
    <span>{{ text }}</span>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { AppConfig } from "@/web/Config";
import { useI18nNs } from "@/web/i18n";
import { requireWidget } from "@/web/settings/utils";
import type { StashPricesWidget } from "@/web/stash-prices/widget";
import { readKeyText } from "@/web/controller/binding-text";
import { useScreenReader } from "./use-screen-reader";

/** The note at the right edge of the overlay, which names the hotkey that reads the game window or says why it showed nothing. */
export default defineComponent({
  setup() {
    const { t } = useI18nNs("screen_reading");
    const { note } = useScreenReader();

    return {
      note,
      text: computed(() =>
        note.value
          ? t(note.value.text, {
              key: readKeyText(AppConfig(), t),
              error: note.value.error ?? "",
              tab: requireWidget<StashPricesWidget>("stash-prices", AppConfig())
                .tabName,
            })
          : "",
      ),
    };
  },
});
</script>

<style lang="postcss" module>
.note {
  @apply absolute right-4 flex items-center px-4 py-2 rounded;
  @apply border border-gray-600 bg-gray-900/90 text-gray-100;
  top: 50%;
  transform: translateY(-50%);
  max-width: 24rem;
  pointer-events: none;
}
</style>
