<template>
  <div class="max-w-md p-2">
    <league-and-account :config="config" />
    <div class="mb-2">
      <div class="flex-1 mb-1">{{ t(":show_seller") }}</div>
      <div class="mb-1 flex">
        <ui-radio v-model="showSeller" :value="false" class="mr-4">{{
          t("No")
        }}</ui-radio>
        <ui-radio v-model="showSeller" value="account" class="mr-4">{{
          t("settings.account_name")
        }}</ui-radio>
        <ui-radio v-model="showSeller" value="ign">{{
          t("settings.last_char_name")
        }}</ui-radio>
      </div>
      <div class="mb-4 italic text-gray-500">{{ t(":highlight_hint") }}</div>
    </div>
    <div class="mb-2">
      <div class="flex-1 mb-1">{{ t(":fill_rolls") }}</div>
      <div class="mb-4 flex">
        <div class="flex mr-6">
          <span class="mr-1">+-</span>
          <input
            v-model.number="searchStatRange"
            class="rounded bg-gray-900 px-1 block w-16 mb-1 font-poe text-center"
          />
          <span class="ml-1">%</span>
        </div>
        <ui-radio v-model="searchStatRange" :value="0">{{
          t(":fill_roll_exact")
        }}</ui-radio>
      </div>
    </div>
    <div class="mb-4">
      <div class="flex-1 mb-1">{{ t(":core_currency") }}</div>
      <div class="mb-1 flex">
        <ui-radio
          v-for="currency of availableCoreCurrencies"
          v-model="coreCurrency"
          :value="currency.id"
          class="mr-4"
          use-bg-selection
        >
          <div class="flex flex-row items-center">
            <ui-item-img
              :icon="currency.icon"
              overflow-hidden
              class="w-8 h-8"
            />
            <div>{{ t(currency.text) }}</div>
          </div>
        </ui-radio>
      </div>
    </div>
    <search-defaults :config="config" />

    <ui-checkbox class="mb-4" v-model="activateStockFilter">{{
      t(":select_stock")
    }}</ui-checkbox>
    <div class="mb-4">
      <div class="flex-1 mb-1">{{ t(":show_volume") }}</div>
      <div class="mb-1 flex">
        <ui-radio v-model="currencyVolume" value="none" class="mr-4">{{
          t("None")
        }}</ui-radio>
        <ui-radio v-model="currencyVolume" value="value" class="mr-4">{{
          t("Currency / Hour")
        }}</ui-radio>
        <ui-radio v-model="currencyVolume" value="item" class="mr-4">{{
          t("Items / Hour")
        }}</ui-radio>
        <ui-radio v-model="currencyVolume" value="both">{{
          t("Both")
        }}</ui-radio>
      </div>
    </div>
    <ui-checkbox class="mb-4" v-model="showCursor">{{
      t(":cursor_pos")
    }}</ui-checkbox>

    <div class="mb-4">
      <div class="flex-1 mb-1">{{ t(":use_tooltip_hover") }}</div>
      <div class="mb-1 flex">
        <ui-radio v-model="tooltipHover" value="off" class="mr-4">{{
          t(":use_tooltip_off")
        }}</ui-radio>
        <ui-radio v-model="tooltipHover" value="keybind" class="mr-4">{{
          t(":use_tooltip_keybind")
        }}</ui-radio>
        <ui-radio v-model="tooltipHover" value="always">{{
          t(":use_tooltip_always")
        }}</ui-radio>
      </div>
    </div>

    <ui-checkbox class="mb-4" v-model="showItemCheck">{{
      t(":show_item_links")
    }}</ui-checkbox>
    <ui-checkbox class="mb-4" v-model="defaultAllSelected">{{
      t(":default_all_selected")
    }}</ui-checkbox>
    <ui-checkbox class="mb-4" v-model="alwaysShowTier">{{
      t(":always_show_tier")
    }}</ui-checkbox>

    <browser-link-setting :config="config" />
    <built-in-browser-setting :config="config" />
    <div class="border-2 rounded border-gray-700 mb-2">
      <div class="bg-gray-700 p-2 mb-2">{{ t(":warn_expensive") }}</div>
      <ui-checkbox
        class="mb-4 mx-2"
        :values="['app', 'api']"
        v-model="collapseListings"
        >{{ t(":accurate_collapsed") }}</ui-checkbox
      >
      <div class="mb-2 mx-2">
        <div class="flex-1 mb-1">{{ t(":auto_search") }}</div>
        <div class="mb-4 flex">
          <ui-toggle
            v-if="hotkeyQuick"
            v-model="smartInitialSearch"
            class="mr-6"
          >
            <span class="bg-gray-900 text-gray-500 rounded px-2">{{
              hotkeyQuick
            }}</span>
          </ui-toggle>
          <ui-toggle v-if="hotkeyLocked" v-model="lockedInitialSearch">
            <span class="bg-gray-900 text-gray-500 rounded px-2">{{
              hotkeyLocked
            }}</span>
          </ui-toggle>
        </div>
      </div>
      <div class="mb-2 mx-2">
        <div class="flex-1 mb-1">{{ t(":extra_delay") }}</div>
        <div class="flex">
          <div class="flex mr-6">
            <input
              :value="apiLatencySeconds"
              @change="setApiLatencySeconds"
              class="rounded bg-gray-900 px-1 block w-16 mb-1 font-poe text-center"
            />
            <span class="ml-2">{{ t("seconds") }}</span>
          </div>
        </div>
      </div>
    </div>

    <div class="border-2 rounded border-gray-700 mb-2">
      <div class="bg-gray-700 p-2 mb-2">{{ t(":warn_advanced") }}</div>

      <div class="mb-2 mx-2">
        <div class="flex-1 mb-1">{{ t(":initial_delay") }}</div>
        <div class="flex">
          <div class="flex mr-6">
            <input
              :value="initialDelay"
              @change="setInitialDelay"
              class="rounded bg-gray-900 px-1 block w-16 mb-1 font-poe text-center"
            />
            <span class="ml-2">{{ t("milliseconds") }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, computed } from "vue";
import { useI18nNs } from "@/web/i18n";
import UiRadio from "@/web/ui/UiRadio.vue";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import UiToggle from "@/web/ui/UiToggle.vue";
import { configModelValue, configProp, requireWidget } from "../settings/utils";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import { usePoeninja } from "../background/Prices.js";
import UiItemImg from "../ui/UiItemImg.vue";
import SearchDefaults from "./SearchDefaults.vue";
import BrowserLinkSetting from "./BrowserLinkSetting.vue";
import BuiltInBrowserSetting from "./BuiltInBrowserSetting.vue";
import LeagueAndAccount from "./LeagueAndAccount.vue";
import { numberSetter } from "../typed-values";

export default defineComponent({
  name: "price_check.name",
  components: {
    UiRadio,
    UiCheckbox,
    UiToggle,
    UiItemImg,
    SearchDefaults,
    BrowserLinkSetting,
    BuiltInBrowserSetting,
    LeagueAndAccount,
  },
  props: configProp(),
  setup(props) {
    const configWidget = computed(() =>
      requireWidget<PriceCheckWidget>("price-check", props.config),
    );

    const { availableCoreCurrencies } = usePoeninja();
    const { t } = useI18nNs("price_check");

    return {
      t,
      showSeller: configModelValue(() => configWidget.value, "showSeller"),
      activateStockFilter: configModelValue(
        () => configWidget.value,
        "activateStockFilter",
      ),
      showCursor: configModelValue(() => configWidget.value, "showCursor"),
      collapseListings: configModelValue(
        () => configWidget.value,
        "collapseListings",
      ),
      hotkeyQuick: computed(() =>
        configWidget.value.hotkey
          ? `${configWidget.value.hotkeyHold} + ${configWidget.value.hotkey}`
          : null,
      ),
      hotkeyLocked: computed(() => configWidget.value.hotkeyLocked),
      smartInitialSearch: configModelValue(
        () => configWidget.value,
        "smartInitialSearch",
      ),
      lockedInitialSearch: configModelValue(
        () => configWidget.value,
        "lockedInitialSearch",
      ),
      coreCurrency: configModelValue(() => configWidget.value, "coreCurrency"),
      currencyVolume: configModelValue(
        () => configWidget.value,
        "currencyVolume",
      ),
      searchStatRange: computed<number>({
        get() {
          return configWidget.value.searchStatRange;
        },
        set(value) {
          if (typeof value !== "number") return;

          if (value >= 0 && value <= 50) {
            configWidget.value.searchStatRange = value;
          }
        },
      }),
      apiLatencySeconds: computed(() => configWidget.value.apiLatencySeconds),
      setApiLatencySeconds: numberSetter(
        () => configWidget.value,
        "apiLatencySeconds",
        { min: 0.5, max: 10 },
      ),
      defaultAllSelected: configModelValue(
        () => configWidget.value,
        "defaultAllSelected",
      ),
      availableCoreCurrencies,
      tooltipHover: configModelValue(
        () => configWidget.value,
        "itemHoverTooltip",
      ),
      showItemCheck: configModelValue(
        () => configWidget.value,
        "showItemCheck",
      ),
      alwaysShowTier: configModelValue(
        () => configWidget.value,
        "alwaysShowTier",
      ),
      initialDelay: computed(() => configWidget.value.initialDelay),
      setInitialDelay: numberSetter(() => configWidget.value, "initialDelay", {
        min: 5,
        max: 400,
      }),
    };
  },
});
</script>
