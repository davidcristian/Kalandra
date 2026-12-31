<template>
  <div>
    <div class="mb-2">{{ t(":overlays_what", { key: priceKey }) }}</div>
    <template v-if="!config.priceOverlay">
      <div class="mb-2 text-gray-500">{{ t(":overlays_log") }}</div>
      <button class="btn mb-2" @click="turnOn">{{ t(":turn_on") }}</button>
    </template>
    <template v-else>
      <client-log-box
        :config="config"
        use="prices"
        @open-general="$emit('open-page', 'general')"
      />
      <stash-prices-option :config="config" />
      <price-switch :config="config" v-model="expedition">{{
        t("expedition_prices.enabled")
      }}</price-switch>
      <price-switch :config="config" v-model="ritual">{{
        t("ritual_prices.enabled")
      }}</price-switch>
    </template>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { holdTab } from "@/web/appraiser/setup";
import { useI18nNs } from "@/web/i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import ClientLogBox from "@/web/screen-reading/ClientLogBox.vue";
import { priceOverlayModel } from "@/web/screen-reading/price-overlay";
import PriceSwitch from "@/web/screen-reading/PriceSwitch.vue";
import type { SettingsPage } from "@/web/settings/menu";
import {
  configModelValue,
  configProp,
  requireWidget,
} from "@/web/settings/utils";
import StashPricesOption from "@/web/stash-prices/StashPricesOption.vue";

/** The step that turns on the prices over the game, with the log and the estimated value that they need. */
export default defineComponent({
  components: { ClientLogBox, PriceSwitch, StashPricesOption },
  props: configProp(),
  emits: { "open-page": (page: SettingsPage) => typeof page === "string" },
  setup(props) {
    const { t } = useI18nNs("setup");
    const priceCheck = () =>
      requireWidget<PriceCheckWidget>("price-check", props.config);

    return {
      t,
      priceKey: computed(
        () => props.config.screenReading.key ?? t("settings.no_key"),
      ),
      expedition: configModelValue(priceCheck, "expeditionPrices"),
      ritual: configModelValue(() => props.config, "ritualPrices"),
      turnOn() {
        // The next step starts it, and it would otherwise read the tab before the user names one
        holdTab(props.config);
        props.config.readClientLog = true;
        priceCheck().suggestedPrice = true;
        priceOverlayModel(() => props.config).value = true;
      },
    };
  },
});
</script>
