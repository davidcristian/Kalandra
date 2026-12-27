<template>
  <price-switch
    :config="config"
    :missing="suggestedPrice ? '' : t(':needs_estimate')"
    v-model="enabled"
    >{{ t(":enabled") }}</price-switch
  >
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { useI18nNs } from "@/web/i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import PriceSwitch from "@/web/screen-reading/PriceSwitch.vue";
import { configProp, requireWidget } from "../settings/utils";
import { setStashPricesEnabled, type StashPricesWidget } from "./widget";

/** The switch of stash prices, which need the estimated value. */
export default defineComponent({
  components: { PriceSwitch },
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("stash_prices");
    const suggestedPrice = computed(
      () =>
        requireWidget<PriceCheckWidget>("price-check", props.config)
          .suggestedPrice,
    );
    const widget = computed(() =>
      requireWidget<StashPricesWidget>("stash-prices", props.config),
    );

    return {
      t,
      suggestedPrice,
      enabled: computed({
        get: () => widget.value.enabled,
        set: (value: boolean) => {
          setStashPricesEnabled(widget.value, value && suggestedPrice.value);
        },
      }),
    };
  },
});
</script>
