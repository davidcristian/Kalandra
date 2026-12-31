<template>
  <div
    class="w-full h-full"
    @mouseenter="isHovered = true"
    @mouseleave="isHovered = false"
  >
    <img :class="$style.img" :src="resolvedSrc" />
    <teleport v-if="isHovered && !disabled" to="body">
      <div :class="$style.imgFullscreenWrapper">
        <img :class="$style.imgFullscreen" :src="resolvedSrc" />
      </div>
    </teleport>
  </div>
</template>

<script setup lang="ts">
import { shallowRef, watch } from "vue";
import { ownImage } from "@/web/background/own-server";

const props = defineProps<{
  src: string;
  disabled?: boolean;
}>();

const isHovered = shallowRef(false);
const resolvedSrc = shallowRef<string>();

async function addressOf(src: string): Promise<string> {
  if (src.includes("://")) return src;
  return src.length < 32
    ? `${import.meta.env.BASE_URL}images/${src}`
    : await ownImage(src);
}

watch(
  () => props.src,
  async (src, _, onCleanup) => {
    let isCurrent = true;
    onCleanup(() => {
      isCurrent = false;
    });
    const address = await addressOf(src);
    if (isCurrent) resolvedSrc.value = address;
  },
  { immediate: true },
);
</script>

<style lang="postcss" module>
.img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.imgFullscreenWrapper {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 1rem;
  pointer-events: none;
  z-index: 2147483647;
}

.imgFullscreen {
  max-height: 100%;
  border: 0.25rem solid theme("colors.gray.900");
  box-shadow:
    0 1px 3px 0 rgba(0, 0, 0, 0.75),
    0 1px 2px 0 rgba(0, 0, 0, 0.75);
}
</style>
