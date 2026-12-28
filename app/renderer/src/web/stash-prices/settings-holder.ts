import { defineComponent } from "vue";
import type { WidgetSpec } from "../overlay/interfaces";
import { stashPricesDefault } from "./widget";

/** Holds the settings of the stash prices in the config's widgets. It draws nothing: `StashHighlights.vue` does. */
export default defineComponent({
  widget: {
    type: "stash-prices",
    instances: "single",
    initInstance: stashPricesDefault,
  } satisfies WidgetSpec,
  setup: () => () => null,
});
