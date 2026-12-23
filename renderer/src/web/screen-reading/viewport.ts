import { shallowRef } from "vue";
import { createGlobalState } from "@vueuse/core";
import type { Viewport } from "@/web/stash-prices/stash-grid";

function readViewport(): Viewport {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: window.devicePixelRatio,
  };
}

/** Returns the size of the overlay, which follows the window. */
export const useViewport = createGlobalState(() => {
  const viewport = shallowRef(readViewport());
  window.addEventListener("resize", () => {
    viewport.value = readViewport();
  });
  return viewport;
});
