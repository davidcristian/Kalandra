<template>
  <div
    id="overlay-window"
    class="overflow-hidden relative w-full h-full"
    :style="{ '--game-panel': poePanelWidth.toFixed(4) + 'px' }"
  >
    <div
      style="top: 0; left: 0; height: 100%; width: 100%; position: absolute"
      :style="{ background: overlayBackground }"
      @click="handleBackgroundClick"
    ></div>
    <stash-highlights v-if="stashHighlights" />
    <expedition-prices v-if="expeditionPrices" />
    <screen-note v-if="screenNote" />
    <open-button v-if="openButton" />
    <template v-for="widget of widgets" :key="widget.wmId">
      <component
        v-show="isVisible(widget.wmId)"
        :config="widget"
        :id="`widget-${widget.wmId}`"
        :is="registry.getWidgetComponent(widget.wmType)"
      />
    </template>
    <pre
      v-if="showLogs"
      class="widget-default-style p-4 mx-auto mt-6 overflow-hidden"
      style="
        max-width: 38rem;
        z-index: 999;
        position: absolute;
        left: 0;
        right: 0;
      "
      >{{ logs }}</pre
    >
    <loading-animation />
    <div
      v-if="showEditingNotification"
      class="widget-default-style p-6 bg-blue-600 mx-auto text-center text-base mt-6"
      style="
        min-width: 30rem;
        z-index: 998;
        width: fit-content;
        position: absolute;
        left: 0;
        right: 0;
      "
    >
      <i18n-t keypath="reopen_settings">
        <span class="bg-blue-800 rounded px-1">{{ overlayKey }}</span>
      </i18n-t>
    </div>
  </div>
</template>

<script lang="ts">
import {
  defineComponent,
  provide,
  shallowRef,
  watch,
  readonly,
  computed,
  onMounted,
  nextTick,
} from "vue";
import { useI18n } from "vue-i18n";
import { Host } from "@/web/background/IPC";
import { Widget, WidgetManager } from "./interfaces";
import { registry } from "./widget-registry.js";
import { AppConfig, saveConfig, pushHostConfig } from "@/web/Config";
import LoadingAnimation from "./LoadingAnimation.vue";
import ExpeditionPrices from "@/web/expedition-prices/ExpeditionPrices.vue";
import { useExpeditionPrices } from "@/web/expedition-prices/use-expedition-prices";
import OpenButton from "@/web/screen-reading/OpenButton.vue";
import ScreenNote from "@/web/screen-reading/ScreenNote.vue";
import { useScreenReader } from "@/web/screen-reading/use-screen-reader";
import { startControllerActions } from "@/web/controller/controller-actions";
import { pricesUse } from "@/web/controller/prices-use";
import StashHighlights from "@/web/stash-prices/StashHighlights.vue";
import { usePricingMode } from "@/web/stash-prices/use-pricing-mode";
import { useStashHighlights } from "@/web/stash-prices/use-stash-highlights";
import { usePoeninja } from "@/web/background/Prices";
import { useLeagues } from "@/web/background/Leagues";
import { useClientLog } from "@/web/client-log/client-log";

type WMID = Widget["wmId"];

export default defineComponent({
  components: {
    ExpeditionPrices,
    LoadingAnimation,
    OpenButton,
    ScreenNote,
    StashHighlights,
  },
  setup() {
    usePoeninja();
    void useLeagues().load(); // load() sets error when it fails
    const { handleLines } = useClientLog();

    const active = shallowRef(!Host.isElectron);
    const hideUI = shallowRef(false);
    const showEditingNotification = shallowRef(false);

    watch(active, (active) => {
      if (active) {
        showEditingNotification.value = false;
      }
    });

    const widgets = computed<Widget[]>({
      get() {
        return AppConfig().widgets;
      },
      set(value) {
        AppConfig().widgets = value;
      },
    });

    window.addEventListener("blur", () => {
      void nextTick(() => {
        saveConfig();
      }); // Nothing waits for the save
    });
    window.addEventListener("focus", () => {
      Host.sendEvent({
        name: "CLIENT->MAIN::used-recently",
        payload: { isOverlay: Host.isElectron },
      });
    });

    Host.onEvent("MAIN->CLIENT::config-changed", () => {
      const widget = topmostOrExclusiveWidget.value;
      if (widget.wmType === "settings") {
        hide(widget.wmId);
      }
    });

    const { isCopying, isOn: isPricing } = usePricingMode();
    // A controller that uses only the buttons of the prices has the focus, but the game shows as without the overlay
    const showsOnlyPrices = computed(
      () => pricesUse.value !== null && !isPricing.value,
    );
    const focus = shallowRef({ overlay: active.value });
    Host.onEvent("MAIN->OVERLAY::focus-change", (state) => {
      // The widgets would flash for each item that the pricing mode copies
      if (!state.overlay && isCopying()) return;
      focus.value = state;
    });
    watch(
      [focus, showsOnlyPrices],
      ([state, hidden]) => {
        active.value = state.overlay && !hidden;

        if (active.value === false) {
          for (const w of widgets.value) {
            if (w.wmFlags.includes("hide-on-blur")) {
              hide(w.wmId);
            }
          }
        } else {
          for (const w of widgets.value) {
            if (w.wmFlags.includes("hide-on-focus")) {
              hide(w.wmId);
            }
          }
        }
      },
      { flush: "sync" },
    );
    Host.onEvent("MAIN->OVERLAY::visibility", (e) => {
      hideUI.value = !e.isVisible;
    });

    startControllerActions();

    Host.onEvent("MAIN->CLIENT::game-log", (e) => {
      handleLines(e.lines);
    });

    onMounted(() => {
      void nextTick(() => {
        Host.sendEvent({
          name: "CLIENT->MAIN::used-recently",
          payload: { isOverlay: Host.isElectron },
        });
        pushHostConfig();
      }); // Nothing waits for the events to be sent
    });

    const size = (() => {
      const size = shallowRef({
        width: window.innerWidth,
        height: window.innerHeight,
      });
      window.addEventListener("resize", () => {
        size.value = {
          width: window.innerWidth,
          height: window.innerHeight,
        };
      });
      return readonly(size);
    })();

    function show(wmId: WMID) {
      bringToTop(wmId);
      const topmostWidget = topmostOrExclusiveWidget.value;
      if (topmostWidget.wmZorder === "exclusive") {
        hide(topmostWidget.wmId);
      }
      const widget = widgets.value.find((_) => _.wmId === wmId);
      if (widget) widget.wmWants = "show";
    }

    function hide(wmId: WMID) {
      const widget = widgets.value.find((_) => _.wmId === wmId);
      if (widget) widget.wmWants = "hide";
    }

    function remove(wmId: WMID) {
      widgets.value = widgets.value.filter((_) => _.wmId !== wmId);
    }

    function setFlag(
      wmId: WMID,
      flag: Widget["wmFlags"][number],
      state: boolean,
    ) {
      const widget = AppConfig().widgets.find((_) => _.wmId === wmId);
      if (!widget) return false;
      const hasFlag = widget.wmFlags.includes(flag);
      if (state === false && hasFlag === true) {
        widget.wmFlags = widget.wmFlags.filter((_) => _ !== flag);
        return true;
      }
      if (state === true && hasFlag === false) {
        widget.wmFlags.push(flag);
        return true;
      }
      return false;
    }

    function bringToTop(wmId: WMID) {
      if (wmId === topmostWidget.value.wmId) return;

      const widget = AppConfig().widgets.find((_) => _.wmId === wmId);
      if (widget && widget.wmZorder !== "exclusive") {
        widget.wmZorder = (topmostWidget.value.wmZorder as number) + 1;
      }
    }

    function create(wmType: Widget["wmType"]) {
      AppConfig().widgets.push({
        wmId: Math.max(0, ...AppConfig().widgets.map((_) => _.wmId)) + 1,
        wmType,
        wmTitle: "",
        wmWants: "hide",
        wmZorder: null,
        wmFlags: ["uninitialized"],
      });
    }

    const visibilityState = computed(() => {
      let showExclusive = AppConfig().widgets.find(
        (w) => w.wmZorder === "exclusive" && w.wmWants === "show",
      );
      if (
        !active.value &&
        showExclusive &&
        showExclusive.wmFlags.includes("invisible-on-blur")
      ) {
        showExclusive = undefined;
      }

      return AppConfig().widgets.map((w) => ({
        wmId: w.wmId,
        isVisible: hideUI.value
          ? active.value &&
            w.wmWants === "show" &&
            w.wmFlags.includes("ignore-ui-visibility")
          : !active.value && w.wmFlags.includes("invisible-on-blur")
            ? false
            : showExclusive
              ? w === showExclusive
              : w.wmWants === "show",
      }));
    });

    // The marks over the stash and the Expedition prices have no widget, so they keep the window shown while the game is active
    const highlights = useStashHighlights().shown;
    const stashHighlights = computed(() => highlights.value && !hideUI.value);
    const pricedRows = useExpeditionPrices().rows;
    const expeditionPrices = computed(
      () => pricedRows.value.length > 0 && !hideUI.value,
    );

    const { note, button } = useScreenReader();
    const screenNote = computed(() => note.value !== null && !hideUI.value);
    // Main takes its click, and only while the game is active
    const openButton = computed(
      () => button.value !== null && !active.value && !hideUI.value,
    );

    const isOverlayVisible = computed(() => {
      if (!Host.isElectron) return true;
      if (active.value) return true;
      if (showEditingNotification.value) return true;
      if (AppConfig().logKeys) return true;
      if (stashHighlights.value || expeditionPrices.value) return true;
      if (screenNote.value || openButton.value) return true;

      return visibilityState.value.some((w) => w.isVisible);
    });

    watch(
      isOverlayVisible,
      (curr, prev) => {
        if (curr === prev) return;

        Host.sendEvent({
          name: "OVERLAY->MAIN::render-state",
          payload: { shouldShow: curr },
        });
      },
      { immediate: true },
    );

    const topmostWidget = computed<Widget>(() => {
      // guaranteed to always exist because of the 'widget-menu'
      return AppConfig()
        .widgets.filter((w) => w.wmZorder !== "exclusive" && w.wmZorder != null)
        .sort((a, b) => (b.wmZorder as number) - (a.wmZorder as number))[0];
    });

    const topmostOrExclusiveWidget = computed<Widget>(() => {
      const showExclusive = AppConfig().widgets.find(
        (w) => w.wmZorder === "exclusive" && w.wmWants === "show",
      );

      return showExclusive || topmostWidget.value;
    });

    watch(
      topmostOrExclusiveWidget,
      (widget, wasWidget) => {
        showEditingNotification.value = widget.wmType === "settings";
        // saveConfig skips saves while an exclusive widget is shown, so save when one closes
        if (
          wasWidget &&
          wasWidget.wmZorder === "exclusive" &&
          wasWidget.wmType !== "settings"
        ) {
          saveConfig();
        }
      },
      { immediate: false },
    );

    const poePanelWidth = computed(() => {
      if (!Host.isElectron) return 0;
      // sidebar is 986px at Wx1600H
      const ratio = 986 / 1600;
      return size.value.height * ratio;
    });

    provide<WidgetManager>("wm", {
      poePanelWidth,
      size,
      active,
      widgets: computed(() => AppConfig().widgets),
      show,
      hide,
      remove,
      bringToTop,
      create,
      setFlag,
    });

    function handleBackgroundClick() {
      if (AppConfig().overlayAlwaysClose) {
        Host.sendEvent({
          name: "OVERLAY->MAIN::focus-game",
          payload: undefined,
        });
      } else if (!Host.isElectron) {
        const widget = topmostOrExclusiveWidget.value;
        if (widget.wmZorder === "exclusive") {
          hide(widget.wmId);
        }
      } else if (AppConfig().overlayBackgroundClose) {
        Host.sendEvent({
          name: "OVERLAY->MAIN::focus-game",
          payload: undefined,
        });
      }
    }

    const overlayBackground = computed<string | undefined>(() => {
      if (!active.value) return undefined;
      return AppConfig().overlayBackground;
    });

    function isVisible(wmId: Widget["wmId"]): boolean {
      return !!visibilityState.value.find((_) => _.wmId === wmId)?.isVisible;
    }

    document.addEventListener("click", (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type === "file") {
        showEditingNotification.value = true;
      }
    });

    function sliceLastLines(text: string, numLines: number) {
      let lfIndex = text.length - 1;
      for (let i = 0; i < numLines; i++) {
        lfIndex = text.lastIndexOf("\n", lfIndex - 1);
        if (lfIndex === -1) return text;
      }
      return text.slice(lfIndex + 1);
    }

    const { t } = useI18n();

    return {
      t,
      poePanelWidth,
      overlayBackground,
      widgets: computed(() => AppConfig().widgets),
      handleBackgroundClick,
      isVisible,
      overlayKey: computed(() => AppConfig().overlayKey),
      get showLogs() {
        return !active.value && AppConfig().logKeys;
      },
      logs: computed(() => sliceLastLines(Host.logs.value, 11)),
      showEditingNotification: computed(
        () => !active.value && showEditingNotification.value,
      ),
      registry,
      stashHighlights,
      expeditionPrices,
      screenNote,
      openButton,
    };
  },
});
</script>
