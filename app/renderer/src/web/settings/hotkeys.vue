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
      <div
        v-if="showDesktopShortcuts"
        class="mb-4 flex flex-col gap-3 max-w-md"
      >
        <div class="flex items-center gap-3">
          <div class="text-gray-400 text-sm flex-1">
            {{ t("settings.configure_desktop_shortcuts_explain") }}
          </div>
          <button class="btn shrink-0" @click="configureDesktopShortcuts">
            {{ t("settings.configure_desktop_shortcuts") }}
          </button>
        </div>
        <div
          v-if="configureShortcutsUnsupported"
          class="text-yellow-400 text-sm"
        >
          {{ t("settings.wayland_configure_shortcuts_unsupported") }}
        </div>
        <div v-if="keyboardPermissionNeeded" class="flex items-center gap-3">
          <div class="text-yellow-400 text-sm flex-1">
            {{ t("settings.wayland_keyboard_permission_explain") }}
          </div>
          <button class="btn shrink-0" @click="requestKeyboardPermission">
            {{ t("settings.wayland_keyboard_permission") }}
          </button>
        </div>
        <div v-else class="text-gray-400 text-sm">
          {{ t("settings.wayland_keyboard_permission_granted") }}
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
import { Host } from "@/web/background/IPC";
import {
  configProp,
  configModelValue,
  _configModelValue,
  requireWidget,
} from "./utils";
import { hotkeyActions } from "../shortcut-actions";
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
const showDesktopShortcuts = computed(() => Host.desktopShortcutsConfig.value);
const configureShortcutsUnsupported = computed(
  () => Host.waylandConfigureShortcutsUnsupported.value,
);
const keyboardPermissionNeeded = computed(
  () => Host.waylandKeyboardPermissionNeeded.value,
);

function configureDesktopShortcuts() {
  Host.sendEvent({
    name: "CLIENT->MAIN::configure-desktop-shortcuts",
    payload: { shortcuts: hotkeyActions(props.config).shortcuts },
  });
}

function requestKeyboardPermission() {
  Host.sendEvent({
    name: "CLIENT->MAIN::configure-desktop-shortcuts",
    payload: { target: "keyboard" },
  });
}

defineExpose({ configureDesktopShortcuts, requestKeyboardPermission });

const { t } = useI18n();
</script>
