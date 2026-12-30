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
          <p v-if="notice" class="max-w-xl text-yellow-400">{{ notice }}</p>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import type { ConfigProblem } from "@ipc/config-problem";
import { waitsForChangedTexts } from "@/web/account/changed-texts";
import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";

const { t } = useI18n();

const SHOWN_MS = 2500;
/** A sentence takes longer to read than the usual two words. */
const NOTICE_MS = 20_000;

const show = shallowRef(false);
const notice = shallowRef<string | null>(null);
let noticeShown = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function showMessage(text: string | null) {
  notice.value = text;
  show.value = true;
  clearTimeout(timer);
  timer = setTimeout(
    () => {
      show.value = false;
    },
    text === null ? SHOWN_MS : NOTICE_MS,
  );
}

function configNotice(problem: ConfigProblem): string {
  if (problem.reason === "no-config") {
    return t("config_not_valid", [problem.file, problem.backup]);
  }
  return t("config_unreadable", [problem.file, problem.message]);
}

async function noticeChangedTexts() {
  try {
    if (await waitsForChangedTexts()) showMessage(t("account.texts_changed"));
  } catch (error) {
    console.warn("[start message] Cannot read the account:", error);
  }
}

Host.onEvent("MAIN->OVERLAY::overlay-attached", () => {
  if (show.value) return;
  const problem = noticeShown ? null : Host.configProblem.value;
  if (!problem && !AppConfig().showAttachNotification) return;
  noticeShown = true;
  showMessage(problem && configNotice(problem));
  if (!problem) void noticeChangedTexts(); // It never rejects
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
