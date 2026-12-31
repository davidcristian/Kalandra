<template>
  <div v-if="otherSite">{{ t(":extension_other_site", { otherSite }) }}</div>
  <div v-else>
    <div class="mb-2">{{ t(":extension_why") }}</div>
    <ol v-if="!isConnected" class="mb-2 list-decimal pl-5">
      <li class="mb-1">
        <a class="border-b" :href="DOWNLOAD" target="_blank">{{
          t(":extension_download")
        }}</a>
        {{ t(":extension_unpack") }}
      </li>
      <li class="mb-1">
        {{ t(":extension_page") }}
        <span class="select-all font-poe text-gray-400">{{
          EXTENSIONS_PAGE
        }}</span>
      </li>
      <li class="mb-1">{{ t(":extension_load") }}</li>
    </ol>
    <a
      v-if="!isConnected"
      class="mb-2 inline-block border-b"
      :href="GUIDE"
      target="_blank"
      >{{ t(":extension_guide") }}</a
    >
    <div class="mb-2 text-gray-500">{{ t(":extension_note") }}</div>
    <browser-link-setting :config="config" />
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { Host } from "@/web/background/IPC";
import { useI18nNs } from "@/web/i18n";
import BrowserLinkSetting from "@/web/price-check/BrowserLinkSetting.vue";
import { tradeApi } from "@/web/price-check/trade/search-site";
import { isBrowserSite } from "@/web/price-check/trade/trade-route";
import { configProp } from "@/web/settings/utils";

const DOWNLOAD =
  "https://github.com/davidcristian/Kalandra/releases/latest/download/Kalandra-Extension.zip";

/** The website can change its steps without a new version of the app, such as once a browser's store has the extension. */
const GUIDE =
  "https://davidcristian.github.io/Kalandra/browser-extension#get-the-extension";

/** Edge opens its own page for it. */
const EXTENSIONS_PAGE = "chrome://extensions";

/** The step that adds Kalandra's extension to the user's browser. */
export default defineComponent({
  components: { BrowserLinkSetting },
  props: configProp(),
  setup() {
    const { t } = useI18nNs("setup");
    return {
      t,
      DOWNLOAD,
      EXTENSIONS_PAGE,
      GUIDE,
      /** The trade site that the searches use when the extension does not work with it. */
      otherSite: computed(() => (isBrowserSite() ? null : tradeApi().host)),
      isConnected: computed(() => Host.browserLink.value.isConnected),
    };
  },
});
</script>
