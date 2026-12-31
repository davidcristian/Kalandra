<template>
  <div class="max-w-md p-2">
    <stash-prices-option :config="config" />
    <appraiser-tab-settings :config="config" />
    <highlight-settings :widget="widget" />
    <screen-note-option :config="config" feature="stash" />
    <detection-settings v-if="hasPicture" :widget="widget" />
  </div>
</template>

<script lang="ts">
import { computed, defineComponent } from "vue";
import AppraiserTabSettings from "../appraiser/AppraiserTabSettings.vue";
import DetectionSettings from "./DetectionSettings.vue";
import HighlightSettings from "./HighlightSettings.vue";
import ScreenNoteOption from "../screen-reading/ScreenNoteOption.vue";
import StashPricesOption from "./StashPricesOption.vue";
import { canCapture } from "../screen-reading/can-capture";
import { configProp, requireWidget } from "../settings/utils";
import type { StashPricesWidget } from "./widget";

export default defineComponent({
  name: "stash_prices.name",
  components: {
    AppraiserTabSettings,
    ScreenNoteOption,
    DetectionSettings,
    HighlightSettings,
    StashPricesOption,
  },
  props: configProp<StashPricesWidget>(),
  setup(props) {
    const widget = computed(() =>
      requireWidget<StashPricesWidget>("stash-prices", props.config),
    );
    return {
      hasPicture: canCapture(),
      widget,
    };
  },
});
</script>
