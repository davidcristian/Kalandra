<template>
  <div>
    <div v-if="usesExtension" class="mb-2">{{ t(":login_why") }}</div>
    <div class="mb-2 flex items-baseline gap-x-2">
      <a
        v-if="isBrowserSite()"
        class="btn"
        :href="LOGIN_PAGE"
        target="_blank"
        >{{ t(":login_open") }}</a
      >
      <button
        class="btn"
        :disabled="isChecking || !config.leagueId"
        @click="check"
      >
        {{ t(":login_check") }}
      </button>
      <span role="status" :class="result.color">{{
        t(result.text, { error })
      }}</span>
    </div>
    <div class="mb-2 text-gray-500">{{ t(":login_note") }}</div>
    <template v-if="!usesExtension">
      <div class="mb-2">{{ t(":login_without_extension") }}</div>
      <built-in-browser-setting :config="config" />
    </template>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, shallowRef } from "vue";
import { LOGIN_PAGE } from "@ipc/browser-link";
import { useI18nNs } from "@/web/i18n";
import BuiltInBrowserSetting from "@/web/price-check/BuiltInBrowserSetting.vue";
import { isBrowserSite } from "@/web/price-check/trade/trade-route";
import { configProp } from "@/web/settings/utils";
import { doneSteps } from "./setup-steps";
import { useSiteSignIn } from "./site-sign-in";

const RESULTS = {
  "no-league": { text: ":login_needs_league", color: "text-orange-400" },
  "none": { text: ":login_unknown", color: "text-gray-500" },
  "checking": { text: ":login_checking", color: "text-gray-500" },
  "signed-in": { text: ":login_done", color: "text-green-500" },
  "signed-out": { text: ":login_missing", color: "text-orange-400" },
  "failed": { text: ":login_failed", color: "text-red-400" },
};

/** The step that signs in to the trade site, and shows whether the searches use it. */
export default defineComponent({
  components: { BuiltInBrowserSetting },
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("setup");
    const state = shallowRef<keyof typeof RESULTS>("none");
    const error = shallowRef("");
    const { link, check } = useSiteSignIn();

    return {
      t,
      LOGIN_PAGE,
      error,
      result: computed(() => {
        if (state.value === "checking") return RESULTS.checking;
        if (doneSteps(props.config, link()).login) {
          return RESULTS["signed-in"];
        }
        return RESULTS[props.config.leagueId ? state.value : "no-league"];
      }),
      isChecking: computed(() => state.value === "checking"),
      isBrowserSite,
      usesExtension: computed(() => link().isConnected && isBrowserSite()),
      async check() {
        state.value = "checking";
        try {
          const isDone = await check(props.config.leagueId ?? "");
          // The link then has the sign-in, which counts until the browser closes or the site changes
          state.value = isDone ? "none" : "signed-out";
        } catch (reason) {
          error.value =
            reason instanceof Error ? reason.message : String(reason);
          state.value = "failed";
        }
      },
    };
  },
});
</script>
