<template>
  <div class="max-w-md p-2">
    <div class="mb-4">
      <div class="flex-1 mb-1">{{ t(":language") }}</div>
      <select v-model="language" class="p-1 rounded bg-gray-700 w-24">
        <option value="en">English</option>
        <option value="ru">Русский</option>
        <option value="cmn-Hant">正體中文</option>
        <option value="ko">한국어</option>
        <option value="ja">日本語</option>
        <option value="de">Deutsch</option>
        <option value="es">Español</option>
        <option value="pt">Português (Brasil)</option>
        <option value="fr">Français</option>
      </select>
    </div>
    <div class="mb-4" v-if="language !== 'en'">
      <div class="flex-1 mb-1">{{ t(":preferred_trade_site") }}</div>
      <select v-model="preferredTradeSite" class="p-1 rounded bg-gray-700 w-24">
        <option value="default">{{ tradeUrl }}</option>
        <option value="www">www.pathofexile.com</option>
      </select>
    </div>
    <div class="mb-4" v-if="language === 'cmn-Hant'">
      <div class="flex-1 mb-1">{{ t("realm") }}</div>
      <div class="flex gap-x-4">
        <ui-radio v-model="realm" value="pc-ggg">{{
          t("realm_intl")
        }}</ui-radio>
        <ui-radio v-model="realm" value="pc-garena">{{
          t("Hotcool")
        }}</ui-radio>
      </div>
    </div>
    <div class="mb-4">
      <div class="flex-1 mb-1">{{ t(":font_size") }}</div>
      <div class="flex gap-1">
        <input
          type="number"
          :min="MIN_FONT_SIZE"
          :max="MAX_FONT_SIZE"
          :value="config.fontSize"
          @change="setFontSize"
          class="rounded bg-gray-900 px-1 block w-16 font-poe text-center"
        />
        <span>px</span>
      </div>
    </div>
    <ui-checkbox class="mb-4" v-model="restoreClipboard">{{
      t(":restore_clipboard")
    }}</ui-checkbox>
    <div class="mb-4">
      <div class="flex-1 mb-1">
        {{ t(":window_title") }}
        <span class="bg-gray-200 text-gray-900 rounded px-1">{{
          t(":restart_required")
        }}</span>
      </div>
      <input
        v-model="windowTitle"
        class="rounded bg-gray-900 px-1 block w-full mb-1 font-poe"
      />
    </div>
    <div class="mb-2">
      <div class="flex-1 mb-1">{{ t(":poe_log_file") }}</div>
      <input
        v-model.trim="clientLog"
        class="rounded bg-gray-900 px-1 block w-full font-sans"
        placeholder="...?/Grinding Gear Games/Path of Exile 2/logs/Client.txt"
      />
    </div>
    <div class="mb-4">
      <div class="flex-1 mb-1">{{ t(":poe_cfg_file") }}</div>
      <input
        v-model.trim="gameConfig"
        class="rounded bg-gray-900 px-1 block w-full font-sans"
        placeholder="...?/My Games/Path of Exile 2/poe2_production_Config.ini"
      />
    </div>
    <ui-checkbox class="mb-1" v-model="readClientLog">{{
      t(":read_client_log")
    }}</ui-checkbox>
    <div class="italic text-gray-500 mb-4">
      {{ t(":client_log_explain") }}
    </div>
    <hr class="mb-4 mx-8 border-gray-700" />
    <div class="mb-2">
      <div class="mb-1">{{ t(":overlay_bg") }}</div>
      <div class="flex gap-4 items-baseline">
        <input
          v-model="overlayBackground"
          class="rounded bg-gray-900 px-1 block w-48 font-poe text-center"
        />
        <ui-radio v-model="overlayBackground" value="rgba(255, 255, 255, 0)">{{
          t(":overlay_bg_none")
        }}</ui-radio>
      </div>
    </div>
    <ui-checkbox
      class="mb-2"
      v-if="overlayBackground !== 'rgba(255, 255, 255, 0)'"
      v-model="overlayBackgroundClose"
      >{{ t(":overlay_bg_focus_game") }}</ui-checkbox
    >
    <ui-checkbox class="mb-4" v-model="showAttachNotification">{{
      t(":show_overlay_ready")
    }}</ui-checkbox>
    <ui-checkbox class="mb-4" v-model="autoSaveSettings">{{
      t(":auto_save")
    }}</ui-checkbox>
    <ui-checkbox class="mb-4" v-model="disableSettingsAnimation">{{
      t(":disable_settings_animation")
    }}</ui-checkbox>
    <ui-checkbox class="mb-4" v-model="showOpenWidgets">{{
      t("widget_menu.always_show")
    }}</ui-checkbox>
    <ui-checkbox class="mb-4" v-model="overlayAlwaysClose">{{
      t(":overlay_always_close")
    }}</ui-checkbox>
    <ui-checkbox class="mb-4" v-model="alwaysShowOverlay">{{
      t(":always_show_overlay")
    }}</ui-checkbox>
    <ui-checkbox class="mb-1" v-model="hideOverlayOnBlur">{{
      t(":hide_overlay_on_blur")
    }}</ui-checkbox>
    <div class="italic text-gray-500 mb-4">
      {{ t(":hide_overlay_on_blur_hint") }}
    </div>
    <div class="mb-4" :class="{ 'p-2 bg-slate-800 rounded': enableAlphas }">
      <ui-checkbox class="mb-4" v-model="enableAlphas">{{
        t(":enable_alphas")
      }}</ui-checkbox>
      <ui-checkbox v-model="libraryAlpha" v-if="enableAlphas">{{
        t(":alpha_library")
      }}</ui-checkbox>
    </div>
    <import-settings />
  </div>
</template>

<script lang="ts">
import { defineComponent, computed } from "vue";
import { useI18nNs } from "@/web/i18n";
import UiRadio from "@/web/ui/UiRadio.vue";
import UiCheckbox from "@/web/ui/UiCheckbox.vue";
import ImportSettings from "./ImportSettings.vue";
import type { WidgetMenu } from "@/web/overlay/widgets";
import {
  alphaModelValue,
  configModelValue,
  configProp,
  requireWidget,
} from "./utils";
import { fontSizeFromInput, MAX_FONT_SIZE, MIN_FONT_SIZE } from "./font-size";
import { settingsDraft } from "./draft";
import { readLogModel } from "@/web/screen-reading/price-overlay";
import { tradeHost } from "@/web/trade-host";

export default defineComponent({
  name: "settings.general",
  components: { ImportSettings, UiRadio, UiCheckbox },
  props: configProp(),
  setup(props) {
    const { t } = useI18nNs("settings");

    return {
      t,
      MIN_FONT_SIZE,
      MAX_FONT_SIZE,
      setFontSize(e: Event) {
        const input = e.target as HTMLInputElement;
        props.config.fontSize = fontSizeFromInput(
          input.value,
          props.config.fontSize,
        );
        input.value = String(props.config.fontSize);
      },
      overlayBackgroundClose: configModelValue(
        () => props.config,
        "overlayBackgroundClose",
      ),
      overlayBackground: configModelValue(
        () => props.config,
        "overlayBackground",
      ),
      clientLog: configModelValue(() => props.config, "clientLog"),
      gameConfig: configModelValue(() => props.config, "gameConfig"),
      language: computed<typeof props.config.language>({
        get() {
          return props.config.language;
        },
        set(value) {
          props.config.language = value;
          settingsDraft.preview("language", value);
          if (value !== "cmn-Hant") {
            props.config.realm = "pc-ggg";
          }
        },
      }),
      tradeUrl: computed(() =>
        tradeHost(props.config.language, props.config.realm),
      ),
      preferredTradeSite: computed<typeof props.config.preferredTradeSite>({
        get() {
          return props.config.preferredTradeSite;
        },
        set(value) {
          props.config.preferredTradeSite = value;
          settingsDraft.preview("preferredTradeSite", value);
        },
      }),

      realm: configModelValue(() => props.config, "realm"),
      restoreClipboard: configModelValue(
        () => props.config,
        "restoreClipboard",
      ),
      showAttachNotification: configModelValue(
        () => props.config,
        "showAttachNotification",
      ),
      autoSaveSettings: configModelValue(
        () => props.config,
        "autoSaveSettings",
      ),
      disableSettingsAnimation: configModelValue(
        () => props.config,
        "disableSettingsAnimation",
      ),
      showOpenWidgets: configModelValue(
        () => requireWidget<WidgetMenu>("menu", props.config),
        "alwaysShow",
      ),
      overlayAlwaysClose: configModelValue(
        () => props.config,
        "overlayAlwaysClose",
      ),
      alwaysShowOverlay: configModelValue(
        () => props.config,
        "alwaysShowOverlay",
      ),
      hideOverlayOnBlur: configModelValue(
        () => props.config,
        "hideOverlayOnBlur",
      ),
      windowTitle: configModelValue(() => props.config, "windowTitle"),
      enableAlphas: configModelValue(() => props.config, "enableAlphas"),
      readClientLog: readLogModel(() => props.config),
      libraryAlpha: alphaModelValue(() => props.config, "library"),
    };
  },
});
</script>
