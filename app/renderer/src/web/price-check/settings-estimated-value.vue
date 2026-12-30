<template>
  <div class="max-w-md p-2">
    <ui-checkbox class="mb-1" v-model="suggestedPrice">{{
      t(":suggested_price")
    }}</ui-checkbox>
    <div class="italic text-gray-500">
      {{ t(":suggested_price_note") }}
    </div>
    <div class="mb-4 italic text-gray-500">
      {{ t(":suggested_price_overlay") }}
    </div>
    <estimate-note />
    <account-box />
    <saved-prices-setting :config="config" />
    <sharing-setting v-if="isSharingOpen" />
    <sharing-soon v-else />
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { SHARING_IS_OPEN } from "@ipc/price-sharing";
import AccountBox from "@/web/account/AccountBox.vue";
import SavedPricesSetting from "@/web/saved-prices/SavedPricesSetting.vue";
import { useI18nNs } from "@/web/i18n";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import { configProp } from "../settings/utils";
import { suggestedPriceModel } from "../screen-reading/price-overlay";
import EstimateNote from "./EstimateNote.vue";
import SharingSetting from "./sharing/SharingSetting.vue";
import SharingSoon from "./sharing/SharingSoon.vue";

export default defineComponent({
  name: "price_check.estimated_value",
  components: {
    AccountBox,
    EstimateNote,
    SavedPricesSetting,
    SharingSetting,
    SharingSoon,
    UiCheckbox,
  },
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("price_check");

    return {
      t,
      suggestedPrice: suggestedPriceModel(() => props.config),
      isSharingOpen: SHARING_IS_OPEN,
    };
  },
});
</script>
