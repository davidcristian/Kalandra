<template>
  <div class="flex gap-px">
    <template v-if="builtin">
      <button
        @click="open(false)"
        class="bg-gray-700 text-gray-400 rounded-l px-2"
      >
        {{ t(text) }}
      </button>
      <button
        @click="open(true)"
        class="bg-gray-700 text-gray-400 rounded-r px-2"
      >
        <i class="fas fa-external-link-alt text-xs" />
      </button>
    </template>
    <button
      v-else
      @click="open(true)"
      class="bg-gray-700 text-gray-400 rounded px-2"
    >
      {{ t(text) }} <i class="fas fa-external-link-alt text-xs" />
    </button>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, computed } from "vue";
import { injectShowBrowser } from "@/web/overlay/injections";
import { useI18n } from "vue-i18n";
import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";
import { PriceCheckWidget } from "@/web/overlay/widgets";
import {
  builtInBrowserLink,
  defaultBrowserLink,
  type TradePage,
} from "./trade-page";

export default defineComponent({
  props: {
    getPage: {
      type: Function as PropType<() => TradePage>,
      required: true,
    },
    text: {
      type: String,
      default: "Trade",
    },
  },
  setup(props) {
    const showBrowser = injectShowBrowser();
    const { t } = useI18n();

    return {
      t,
      builtin: computed(() => {
        if (!Host.isElectron) return false;
        const priceCheck = AppConfig("price-check") as PriceCheckWidget;
        return priceCheck.builtinBrowser;
      }),
      async open(isExternal: boolean) {
        const page = props.getPage();
        if (isExternal) {
          window.open(await defaultBrowserLink(page));
        } else {
          showBrowser(await builtInBrowserLink(page));
        }
      },
    };
  },
});
</script>
