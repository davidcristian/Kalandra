<template>
  <div :class="$style.page">
    <settings-window
      v-if="settings"
      :config="settings"
      :first-page="firstPage"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, provide, shallowRef, watch } from "vue";
import { SETUP_HASH } from "@ipc/settings-window";
import { useLeagues } from "@/web/background/Leagues";
import { AppConfig } from "@/web/Config";
import type { Widget, WidgetManager } from "@/web/overlay/interfaces";
import { settingsDraft } from "./draft";
import SettingsWindow from "./SettingsWindow.vue";

void useLeagues().load(); // load() sets error when it fails

const firstPage = window.location.hash === SETUP_HASH ? "setup" : "hotkeys";
const settings = computed(() => AppConfig<Widget>("settings"));
const isClosing = shallowRef(false);

// Without the focus, or before it closes, the window saves the last change at once
const active = shallowRef(true);
window.addEventListener("focus", () => {
  active.value = true;
});
for (const leave of ["blur", "beforeunload"]) {
  window.addEventListener(leave, () => {
    active.value = false;
  });
}

const viewSize = () => ({
  width: window.innerWidth,
  height: window.innerHeight,
});
const size = shallowRef(viewSize());
window.addEventListener("resize", () => {
  size.value = viewSize();
});

function show() {
  if (settings.value) settings.value.wmWants = "show";
}

function hide() {
  isClosing.value = true;
  if (settings.value) settings.value.wmWants = "hide";
}

onMounted(async () => {
  await nextTick(); // SettingsWindow hides itself in the first one
  show();
});

// A config that the overlay saved has this window hidden
watch(
  () => settings.value?.wmWants,
  (wmWants) => {
    if (wmWants !== "hide" || isClosing.value || !settingsDraft.copy.value) {
      return;
    }
    show();
    // Changes that wait for Save stay
    if (settingsDraft.copy.value.autoSaveSettings) {
      settingsDraft.open(AppConfig());
    }
  },
  { flush: "sync" },
);

watch(isClosing, async () => {
  await nextTick(); // the window saves its last change when it hides
  window.close();
});

const unused = () => {};
provide<WidgetManager>("wm", {
  poePanelWidth: computed(() => 0),
  size,
  active,
  widgets: computed(() => AppConfig().widgets),
  show,
  hide,
  remove: unused,
  bringToTop: unused,
  create: unused,
  setFlag: unused,
});
</script>

<style lang="postcss" module>
.page {
  --settings-width: none;
  --settings-height: none;
  --settings-below: none;
  position: relative;
  height: 100%;

  :global(.cursor-move) {
    -webkit-app-region: drag;

    button {
      -webkit-app-region: no-drag;
    }
  }

  > div > div {
    animation: none !important;
  }
}
</style>
