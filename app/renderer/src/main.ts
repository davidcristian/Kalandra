import { createApp, watch } from "vue";
import App from "./web/App.vue";
import * as I18n from "./web/i18n";
import * as Data from "./assets/data";
import { initConfig, AppConfig } from "./web/Config";
import { connectParserSettings } from "./web/parser-settings";
import { Host } from "./web/background/IPC";
import { connectAppearance } from "./web/settings/appearance";
import { connectTradeLists } from "./web/background/TradeData";
import { startApp } from "./web/startup";
import { clickWithCtrlOnMac } from "./web/ui/mac-ctrl-click";
import { convertTextMarks } from "./web/map-check/saved-marks";
import type { ItemCheckWidget } from "./web/item-check/widget";

// Map check marks saved before version 37 are stat text, and only the game data of the
// text's language finds its stat, so each data load converts the marks it can
function convertMapCheckMarks() {
  const itemCheck = AppConfig<ItemCheckWidget>("item-check");
  if (!itemCheck) return;
  convertTextMarks(itemCheck.maps.selectedStats, Data.STAT_BY_MATCH_STR);
}

async function start() {
  await initConfig();
  connectParserSettings();
  connectAppearance();
  connectTradeLists();
  const i18nPlugin = await I18n.init(AppConfig().language);
  await Data.init(AppConfig().language);
  convertMapCheckMarks();
  void Host.init(); // It never rejects, and Host keeps what the page sends until the connection opens

  watch(
    () => AppConfig().language,
    async () => {
      await Data.loadForLang(AppConfig().language);
      convertMapCheckMarks();
      await I18n.loadLang(AppConfig().language);
    },
  );

  clickWithCtrlOnMac(document, navigator.userAgent);
  const app = createApp(App);
  app.use(i18nPlugin);
  app.mount("#app");
  if (import.meta.env.DEV) {
    app.config.performance = true;
    console.error("DEV MODE");
  }
}

function showStartupError(message: string) {
  const box = document.createElement("div");
  box.className =
    "m-6 p-4 max-w-2xl rounded border border-red-400 bg-gray-900 text-base text-gray-100 whitespace-pre-wrap";
  box.textContent = message;
  document.getElementById("app")?.replaceChildren(box);
}

void startApp(start, showStartupError); // startApp() logs and shows a failed start
