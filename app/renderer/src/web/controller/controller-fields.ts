import { computed, type ComputedRef } from "vue";
import { settingsDraft } from "@/web/settings/draft";

/** Returns whether the Settings window shows the controller fields, as the setting in its edited copy says. */
export function useControllerFields(): ComputedRef<boolean> {
  return computed(() => settingsDraft.copy.value?.controller.enabled ?? false);
}
