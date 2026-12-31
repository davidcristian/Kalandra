<template>
  <div class="mb-4">
    <ui-checkbox v-model="browserLink">{{ t(":browser_link") }}</ui-checkbox>
    <div v-if="browserLink" class="mt-1 flex gap-x-2 text-gray-500">
      {{ t(state) }}
      <a v-if="step" class="border-b" :href="step.address" target="_blank">{{
        t(step.text)
      }}</a>
    </div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { LOGIN_PAGE } from "@ipc/browser-link";
import { Host } from "@/web/background/IPC";
import { useI18nNs } from "@/web/i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import { configModelValue, configProp, requireWidget } from "../settings/utils";
import UiCheckbox from "../ui/UiCheckbox.vue";

/** What the user can do about a missing browser or sign-in. */
const GET = {
  text: ":browser_link_get",
  address: "https://davidcristian.github.io/Kalandra/browser-extension",
};
const SIGN_IN = {
  text: ":browser_link_sign_in",
  address: LOGIN_PAGE,
};

/** The switch for the trade searches through the browser extension, and whether one is connected. */
export default defineComponent({
  components: { UiCheckbox },
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("price_check");
    return {
      t,
      browserLink: configModelValue(
        () => requireWidget<PriceCheckWidget>("price-check", props.config),
        "browserLink",
      ),
      step: computed(() => {
        const { isConnected, isSignedIn, isAppSignedIn } =
          Host.browserLink.value;
        if (!isConnected) return GET;
        return isSignedIn === false && !isAppSignedIn ? SIGN_IN : null;
      }),
      state: computed(() => {
        const { isConnected, isSignedIn, isAppSignedIn } =
          Host.browserLink.value;
        if (!isConnected) return ":browser_link_missing";
        if (isAppSignedIn) return ":browser_link_app_signed_in";
        if (isSignedIn === null) return ":browser_link_connected";
        return isSignedIn
          ? ":browser_link_signed_in"
          : ":browser_link_signed_out";
      }),
    };
  },
});
</script>
