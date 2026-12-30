<template>
  <div
    class="flex flex-col gap-4 p-2"
    :class="hasController ? 'max-w-xl' : 'max-w-md'"
  >
    <div class="flex items-end mb-4">
      <label class="flex-1">{{ t(":log_item_key") }}</label>
      <div>
        <binding-labels />
        <binding-input v-model="logItemButtons.value">
          <hotkey-input v-model="logItemKey" />
        </binding-input>
      </div>
    </div>
    <div class="mb-2">
      <div class="flex-1 mb-1">{{ t(":output_folder") }}</div>
      <input
        v-model.trim="outputFolder"
        class="rounded bg-gray-900 px-1 block w-full font-sans"
        placeholder="...?/AppData/Roaming/kalandra/apt-data/csv-data"
      />
    </div>
    <profile-settings selected-profile="chaos" :profiles="profiles" />
  </div>
</template>

<script lang="ts">
import { defineComponent, computed } from "vue";
import { useI18nNs } from "@/web/i18n";
import {
  configModelValue,
  configProp,
  requireWidget,
} from "../settings/utils.js";
import { pathModel } from "../typed-values";
import { LibraryWidget } from "./widget.js";
import HotkeyInput from "../settings/HotkeyInput.vue";
import BindingInput from "../controller/BindingInput.vue";
import BindingLabels from "../controller/BindingLabels.vue";
import { bindingModel } from "../controller/bindings";
import { useControllerFields } from "../controller/controller-fields";
import ProfileSettings from "./ProfileSettings.vue";

export default defineComponent({
  name: "library.name",
  components: { HotkeyInput, BindingInput, BindingLabels, ProfileSettings },
  props: configProp(),
  setup(props) {
    const configLibraryWidget = computed(() =>
      requireWidget<LibraryWidget>("library", props.config),
    );

    const { t } = useI18nNs("library");

    return {
      t,
      hasController: useControllerFields(),
      logItemButtons: bindingModel(() => props.config.controller, "log-item"),
      logItemKey: configModelValue(
        () => configLibraryWidget.value,
        "logItemKey",
      ),
      outputFolder: pathModel(
        () => configLibraryWidget.value,
        "libraryOutputPath",
      ),
      profiles: computed(() => configLibraryWidget.value.profiles),
    };
  },
});
</script>
