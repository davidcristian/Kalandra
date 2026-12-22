import { createGlobalState } from "@vueuse/core";
import { shallowRef, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { logToMain } from "@/web/background/log-to-main";
import { isTownOrHideout, useClientLog } from "@/web/client-log/client-log";
import { requireWidget } from "@/web/settings/utils";
import { type CaptureEnvironment, openGameCapture } from "./frame-source";
import { createStashDetector, FRAME_MS } from "./stash-detector";
import type { Viewport } from "./stash-grid";
import { useStashReader } from "./use-stash-reader";
import { type StashPricesWidget, TOGGLE_TARGET } from "./widget";

/** Returns the page's way to capture: `getDisplayMedia()`, a video element and an offscreen canvas. */
export function browserCapture(): CaptureEnvironment<
  HTMLVideoElement,
  MediaStream
> {
  return {
    getDisplayMedia: async (options) =>
      await navigator.mediaDevices.getDisplayMedia(options),
    play: async (stream) => {
      const video = document.createElement("video");
      video.muted = true;
      video.srcObject = stream;
      await video.play();
      return video;
    },
    createContext: (width, height) => {
      const context = new OffscreenCanvas(width, height).getContext("2d", {
        willReadFrequently: true,
      });
      if (context === null) throw new Error("the page has no 2D canvas");
      return context;
    },
  };
}

function readViewport(): Viewport {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: window.devicePixelRatio,
  };
}

/** Returns the app's one detector of the open stash tab, which follows the widget, the listings, the area and the game's focus. */
export const useStashDetector = createGlobalState(() => {
  const reader = useStashReader();
  const viewport = shallowRef(readViewport());
  const { area } = useClientLog();
  // The last area stays in `area` after the user turns the log off, so it counts only while the log is read
  const awayFromStash = () =>
    AppConfig().readClientLog &&
    area.value !== null &&
    !isTownOrHideout(area.value);
  const widget = () =>
    requireWidget<StashPricesWidget>("stash-prices", AppConfig());
  const detector = createStashDetector({
    settings: () => ({
      enabled: widget().enabled,
      capture: widget().captureEnabled,
      tabName: widget().tabName,
      correction: widget().gridCorrection,
    }),
    listings: () => reader.state.listings,
    platform: () => {
      if (!Host.isElectron) return "browser";
      return navigator.userAgent.includes("Windows") ? null : "not-windows";
    },
    awayFromStash,
    gameActive: () => Host.focus.value.game,
    viewport: () => viewport.value,
    openCapture: async () =>
      await openGameCapture(browserCapture(), 1000 / FRAME_MS),
    tabChanged: () => {
      reader.expectChange(false);
    },
    log: (message) => {
      logToMain("warn", message);
    },
  });
  Host.onEvent("MAIN->CLIENT::widget-action", (action) => {
    if (action.target !== TOGGLE_TARGET) return;
    detector.toggle();
    if (detector.state.open) reader.expectChange(true);
  });
  window.addEventListener("resize", () => {
    viewport.value = readViewport();
  });
  watch(
    () => [
      widget().enabled,
      widget().captureEnabled,
      widget().tabName,
      ...Object.values(widget().gridCorrection),
      reader.state.listings,
      awayFromStash(),
      Host.focus.value.game,
      viewport.value,
    ],
    () => {
      detector.update();
    },
    { immediate: true },
  );
  return detector;
});
