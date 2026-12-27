<template>
  <div class="p-2">
    <div class="mb-2 bg-gray-700 rounded px-2 py-1 leading-none">
      <i class="fas fa-info-circle"></i> {{ t("settings.clear_hotkey") }}
    </div>
    <div :class="hasController ? 'max-w-[37.5rem]' : 'max-w-md'">
      <ui-checkbox class="mb-1" v-model="controllerEnabled">{{
        t("settings.bind_controller")
      }}</ui-checkbox>
      <div class="italic text-gray-500 mb-4">
        {{ t("settings.bind_controller_explain") }}
      </div>
      <div class="flex flex-col gap-4 mb-8">
        <HotkeysGeneric :hotkeys="hotkeys.slice(0, 1)" />
        <ui-checkbox v-model="restoreClipboard">{{
          t("settings.restore_clipboard")
        }}</ui-checkbox>
        <HotkeysGeneric :hotkeys="hotkeys.slice(1)" />
      </div>
      <div class="mb-8 flex max-w-md">
        <label class="flex-1">{{ t("settings.stash_scroll") }}</label>
        <div class="flex gap-x-4">
          <ui-radio v-model="stashScroll" :value="true" class="font-poe"
            >Ctrl + MouseWheel</ui-radio
          >
          <ui-radio v-model="stashScroll" :value="false">{{
            t("Disabled")
          }}</ui-radio>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
export default {
  name: "settings.hotkeys",
};
</script>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import {
  configProp,
  configModelValue,
  _configModelValue,
  requireWidget,
} from "./utils";
import { PriceCheckWidget } from "@/web/overlay/interfaces";
import { ItemCheckWidget } from "../item-check/widget.js";

import { bindingModel, type BindingSlot } from "../controller/bindings";
import { useControllerFields } from "../controller/controller-fields";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import UiRadio from "@/web/ui/UiRadio.vue";
import HotkeysGeneric, { HotkeySchema } from "../settings/HotkeysGeneric.vue";

const props = defineProps(configProp());

const hasController = useControllerFields();
const buttonsOf = (slot: BindingSlot) =>
  bindingModel(() => props.config.controller, slot);

const hotkeys = computed<HotkeySchema[]>(() => {
  const priceCheckWidget = requireWidget<PriceCheckWidget>(
    "price-check",
    props.config,
  );
  const itemCheckWidget = requireWidget<ItemCheckWidget>(
    "item-check",
    props.config,
  );
  return [
    {
      translationKey: "price_check.name",
      items: [
        {
          translationKey: "price_check.hotkey",
          config: {
            modKey: _configModelValue(priceCheckWidget, "hotkeyHold"),
            nonModKey: _configModelValue(priceCheckWidget, "hotkey"),
          },
          buttons: buttonsOf("price-check"),
        },
        {
          translationKey: "price_check.hotkey_locked",
          config: _configModelValue(priceCheckWidget, "hotkeyLocked"),
          buttons: buttonsOf("price-check-locked"),
        },
      ],
    },
    {
      translationKey: "settings.overlay",
      config: _configModelValue(props.config, "overlayKey"),
      required: true,
      buttons: buttonsOf("overlay"),
    },
    {
      translationKey: ["map_check.name", "item.info"],
      config: _configModelValue(itemCheckWidget, "hotkey"),
      buttons: buttonsOf("item-check"),
    },
  ];
});

const controllerEnabled = configModelValue(
  () => props.config.controller,
  "enabled",
);
const restoreClipboard = configModelValue(
  () => props.config,
  "restoreClipboard",
);
const stashScroll = configModelValue(() => props.config, "stashScroll");

const { t } = useI18n();
</script>
