import { AppConfig, type Config } from "@/web/Config";
import { overlayPrices } from "@/web/screen-reading/price-overlay";
import { findWidget } from "@/web/settings/utils";
import { appraiserDefault, type AppraiserWidget, WIDGET_TYPE } from "./widget";

/** Returns the widget of a config. One without it counts as off. */
export function appraiserWidget(config: Config = AppConfig()): AppraiserWidget {
  return (
    findWidget<AppraiserWidget>(WIDGET_TYPE, config) ?? {
      ...appraiserDefault(),
      enabled: false,
    }
  );
}

/** Returns whether the user wants the appraiser, whatever the server says. */
export function isWanted(): boolean {
  const { stash, expedition } = overlayPrices(AppConfig());
  return (stash || expedition) && appraiserWidget().enabled;
}
