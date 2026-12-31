<template>
  <transition
    enter-active-class="animate__animated animate__fadeIn"
    leave-active-class="animate__animated animate__backOutDown"
  >
    <div :class="$style.widget" v-if="show">
      <div :class="$style.box">
        <div class="py-2 px-4">
          <div class="text-base">Kalandra</div>
          <p>{{ t("app_is_ready") }}</p>
          <p
            v-for="(line, index) in notices"
            :key="index"
            class="max-w-xl text-yellow-400"
          >
            {{ line }}
          </p>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { onUnmounted, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import type { ConfigProblem } from "@ipc/config-problem";
import type { UnregisteredHotkey } from "@ipc/hotkeys";
import { waitsForChangedTexts } from "@/web/account/changed-texts";
import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";

const { t } = useI18n();

const SHOWN_MS = 2500;
/** A sentence takes longer to read than the usual two words. */
const NOTICE_MS = 20_000;
const WAYLAND_NOTICE_MIN_VISIBLE_MS = 3000;

const show = shallowRef(false);
const notices = shallowRef<string[]>([]);
let configNoticeShown = false;
let clipboardNoticeShown = false;
let shortcutsNoticeShown = false;
let keyboardNoticeShown = false;
let waylandNoticeShownAt: number | null = null;
let attached = false;
let gameFocused = Host.focus.value.game;
let unapprovedWayland = hasUnapprovedWaylandHotkeys(
  Host.unregisteredHotkeys.value,
);
let hideTimer: ReturnType<typeof setTimeout> | undefined;

function configNotice(problem: ConfigProblem): string {
  if (problem.reason === "no-config") {
    return t("config_not_valid", [problem.file, problem.backup]);
  }
  return t("config_unreadable", [problem.file, problem.message]);
}

function hasUnapprovedWaylandHotkeys(
  hotkeys: readonly UnregisteredHotkey[],
): boolean {
  return hotkeys.some((hotkey) => hotkey.reason === "desktop-unapproved");
}

function showBanner(lines: string[], durationMs: number) {
  if (hideTimer !== undefined) clearTimeout(hideTimer);
  notices.value = lines;
  show.value = true;
  hideTimer = setTimeout(() => {
    show.value = false;
    hideTimer = undefined;
  }, durationMs);
}

async function noticeChangedTexts() {
  try {
    if (await waitsForChangedTexts()) {
      const line = t("account.texts_changed");
      const base = show.value
        ? notices.value.filter((item) => item !== line)
        : [];
      showBanner([...base, line], NOTICE_MS);
    }
  } catch (error) {
    console.warn("[start message] Cannot read the account:", error);
  }
}

function pendingWaylandLines(): string[] {
  const lines: string[] = [];
  if (!clipboardNoticeShown && Host.waylandClipboardMissing.value) {
    clipboardNoticeShown = true;
    lines.push(t("wayland_clipboard_missing"));
  }
  if (!shortcutsNoticeShown && unapprovedWayland) {
    shortcutsNoticeShown = true;
    lines.push(t("wayland_shortcuts_notice"));
  }
  if (!keyboardNoticeShown && Host.waylandKeyboardPermissionNeeded.value) {
    keyboardNoticeShown = true;
    lines.push(t("wayland_keyboard_notice"));
  }
  if (lines.length > 0) waylandNoticeShownAt = Date.now();
  return lines;
}

function removeNoticeLine(text: string) {
  if (!show.value || !notices.value.includes(text)) return;
  notices.value = notices.value.filter((line) => line !== text);
  if (notices.value.length === 0 && !AppConfig().showAttachNotification) {
    if (hideTimer !== undefined) {
      clearTimeout(hideTimer);
      hideTimer = undefined;
    }
    show.value = false;
  }
}

function showPendingWaylandNotices() {
  if (!attached || !gameFocused) return;
  const added = pendingWaylandLines();
  if (added.length === 0) return;
  const base = show.value ? notices.value : [];
  showBanner([...base, ...added], NOTICE_MS);
}

const attachListener = Host.onEvent("MAIN->OVERLAY::overlay-attached", () => {
  attached = true;
  unapprovedWayland = hasUnapprovedWaylandHotkeys(
    Host.unregisteredHotkeys.value,
  );
  if (show.value) return;
  const lines: string[] = [];
  const problem = configNoticeShown ? null : Host.configProblem.value;
  if (problem) {
    configNoticeShown = true;
    lines.push(configNotice(problem));
  }
  if (gameFocused) lines.push(...pendingWaylandLines());
  if (lines.length === 0 && !AppConfig().showAttachNotification) return;
  showBanner(lines, lines.length > 0 ? NOTICE_MS : SHOWN_MS);
  if (!problem && AppConfig().showAttachNotification) {
    void noticeChangedTexts(); // It never rejects
  }
});

const focusListener = Host.onEvent("MAIN->OVERLAY::focus-change", (focus) => {
  gameFocused = focus.game;
  if (focus.game) {
    showPendingWaylandNotices();
    return;
  }
  if (
    waylandNoticeShownAt !== null &&
    Date.now() - waylandNoticeShownAt < WAYLAND_NOTICE_MIN_VISIBLE_MS
  ) {
    // Overlay was hidden before the player could read the notice; show it again on next focus
    const clipText = t("wayland_clipboard_missing");
    const keyText = t("wayland_shortcuts_notice");
    const permText = t("wayland_keyboard_notice");
    if (notices.value.includes(clipText)) clipboardNoticeShown = false;
    if (notices.value.includes(keyText)) shortcutsNoticeShown = false;
    if (notices.value.includes(permText)) keyboardNoticeShown = false;
    waylandNoticeShownAt = null;
  }
});

const hotkeysListener = Host.onEvent(
  "MAIN->CLIENT::unregistered-hotkeys",
  ({ hotkeys }) => {
    unapprovedWayland = hasUnapprovedWaylandHotkeys(hotkeys);
    if (!unapprovedWayland) {
      removeNoticeLine(t("wayland_shortcuts_notice"));
      return;
    }
    showPendingWaylandNotices();
  },
);

const desktopConfigListener = Host.onEvent(
  "MAIN->CLIENT::desktop-shortcuts-config",
  ({ keyboardPermissionNeeded, remindKeyboardPermission }) => {
    if (!keyboardPermissionNeeded) {
      removeNoticeLine(t("wayland_keyboard_notice"));
      return;
    }
    if (remindKeyboardPermission) {
      const line = t("wayland_keyboard_notice");
      const base = show.value
        ? notices.value.filter((item) => item !== line)
        : [];
      keyboardNoticeShown = true;
      waylandNoticeShownAt = Date.now();
      showBanner([...base, line], NOTICE_MS);
      return;
    }
    showPendingWaylandNotices();
  },
);

// Save closes the settings, which say it too
const browserDataListener = Host.onEvent(
  "MAIN->CLIENT::built-in-browser-data",
  ({ isLeft }) => {
    if (!isLeft) return;
    const line = t("price_check.browser_data_left");
    const base = show.value
      ? notices.value.filter((item) => item !== line)
      : [];
    showBanner([...base, line], NOTICE_MS);
  },
);

onUnmounted(() => {
  if (hideTimer !== undefined) clearTimeout(hideTimer);
  attachListener.abort();
  focusListener.abort();
  hotkeysListener.abort();
  desktopConfigListener.abort();
  browserDataListener.abort();
});
</script>

<style lang="postcss" module>
.widget {
  position: absolute;
  display: flex;
  width: 100%;
  justify-content: center;
  bottom: 20%;
}

.box {
  position: relative;
  display: flex;
  @apply bg-gray-800;
  @apply text-gray-100;
  @apply rounded;
  box-shadow: 0px 0px 1px 2px rgb(255 255 255 / 20%);
}

.box::before {
  position: absolute;
  content: "";
  background: url("/images/kalandra.png") no-repeat top right/contain;
  right: 100%;
  width: 100%;
  height: 100%;
  max-width: 78px;
  @apply mr-2;
  pointer-events: none;
  filter: drop-shadow(2px 4px 6px #000);
}
</style>
