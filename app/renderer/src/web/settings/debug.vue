<template>
  <div class="layout-column">
    <div class="p-2 shadow">
      <ui-checkbox v-model="logKeys">{{
        t("settings.debug_hotkeys")
      }}</ui-checkbox>
      <ui-checkbox v-if="hasNewSite" v-model="newTradeSite" class="mt-1">{{
        t("settings.new_trade_site")
      }}</ui-checkbox>
    </div>
    <pre class="p-2 overflow-y-scroll flex-1">{{ logs }}</pre>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { useI18n } from "vue-i18n";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { configProp, configModelValue } from "./utils";
import { Host } from "@/web/background/IPC";
import { tradeHost } from "@/web/trade-host";

export default defineComponent({
  name: "settings.debug",
  components: { UiCheckbox },
  props: configProp(),
  setup(props) {
    const { t } = useI18n();

    return {
      t,
      logs: Host.logs,
      logKeys: configModelValue(() => props.config, "logKeys"),
      newTradeSite: configModelValue(() => props.config, "newTradeSite"),
      hasNewSite: computed(() => {
        const { language, realm, preferredTradeSite } = props.config;
        const isEnglish = tradeHost(language, realm) === "www.pathofexile.com";
        return isEnglish || preferredTradeSite === "www";
      }),
    };
  },
});
</script>
