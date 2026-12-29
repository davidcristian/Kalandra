<template>
  <div class="mb-4" :class="{ 'opacity-50': !isSignedIn }">
    <ui-checkbox :disabled="!isSignedIn" v-model="savedPrices">{{
      t(":use")
    }}</ui-checkbox>
    <div class="italic text-gray-500">{{ t(":note") }}</div>
    <label class="mt-1 flex items-center gap-x-2">
      {{ t(":hours") }}
      <input
        v-model.lazy.number="hours"
        type="number"
        :disabled="!isSignedIn"
        class="rounded bg-gray-900 px-1 block w-16 font-poe text-center"
      />
    </label>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import { Host } from "@/web/background/IPC";
import { useI18nNs } from "@/web/i18n";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import {
  configModelValue,
  configProp,
  requireWidget,
} from "@/web/settings/utils";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { clampHours } from "./saved-prices";

/** The setting that caches the price overlay's values in the user's account, which needs a sign-in to Kalandra's website. */
export default defineComponent({
  components: { UiCheckbox },
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("saved_prices");
    const widget = () =>
      requireWidget<PriceCheckWidget>("price-check", props.config);
    return {
      t,
      isSignedIn: computed(() => Host.account.value.status === "signed-in"),
      savedPrices: configModelValue(widget, "savedPrices"),
      hours: computed({
        get: () => widget().savedPriceHours,
        set: (value: number) => {
          widget().savedPriceHours = clampHours(value);
        },
      }),
    };
  },
});
</script>
