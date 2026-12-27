<template>
  <div class="flex flex-col min-w-0">
    <div v-if="page.state !== 'loaded'" class="bg-gray-800 text-gray-200 p-4">
      <div v-if="page.state === 'loading'">
        {{ t("browser.loading", [pageHost(page.url)]) }}
      </div>
      <div v-else-if="page.state === 'error-status'">
        {{ t("browser.error_status", [pageHost(page.url), page.status]) }}
      </div>
      <ui-error-box v-else>
        <template #name>{{
          t("browser.failed", [pageHost(page.url)])
        }}</template>
        <p>{{ t(`browser.reason_${page.reason}`) }}</p>
        <p class="text-gray-500">{{ page.error }}</p>
        <template #actions>
          <button class="btn" @click="open(page.url)">{{ t("Retry") }}</button>
        </template>
      </ui-error-box>
    </div>
    <webview
      ref="view"
      class="flex-1"
      width="100%"
      height="100%"
      @did-start-navigation="onStartNavigation"
      @did-navigate="onNavigate"
      @did-fail-load="onFailLoad"
      @did-stop-loading="onStopLoading"
    />
  </div>
</template>

<script setup lang="ts">
import { shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import UiErrorBox from "@/web/ui/UiErrorBox.vue";
import { pageHost, usePageLoad } from "./page-load";

const { t } = useI18n();
const view = shallowRef<HTMLIFrameElement>();
const {
  page,
  start,
  onStartNavigation,
  onNavigate,
  onFailLoad,
  onStopLoading,
} = usePageLoad();

/** Opens the address, also when it is the one already open. */
function open(url: string) {
  if (!view.value) return;
  start(url);
  view.value.src = url;
}

defineExpose({ open });
</script>
