<template>
  <div
    v-if="button && hasFocus"
    :class="$style.open"
    :style="style"
    :aria-label="t(':open')"
  >
    <i class="fas fa-tags" />
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { Host } from "@/web/background/IPC";
import { useI18nNs } from "@/web/i18n";
import { useScreenReader } from "./use-screen-reader";

/** The button above the experience bar. It takes no click itself: main tells the page of one while the game is active. */
export default defineComponent({
  setup() {
    const { t } = useI18nNs("screen_reading");
    const { button } = useScreenReader();

    return {
      t,
      button,
      // With `alwaysShowOverlay` the overlay stays in view over another program, which the button would cover
      hasFocus: computed(
        () => Host.focus.value.game || Host.focus.value.overlay,
      ),
      style: computed(
        () =>
          button.value && {
            left: `${button.value.x}px`,
            top: `${button.value.y}px`,
            width: `${button.value.width}px`,
            height: `${button.value.height}px`,
            fontSize: `${button.value.height * 0.48}px`,
          },
      ),
    };
  },
});
</script>

<style lang="postcss" module>
/* The muted bronze of the frames in the game's own bar */
.open {
  @apply absolute flex items-center justify-center rounded-sm leading-none;
  border: 1px solid rgb(120 98 62 / 45%);
  background: rgb(14 11 8 / 55%);
  color: rgb(178 154 108 / 75%);
  pointer-events: none;
}
</style>
