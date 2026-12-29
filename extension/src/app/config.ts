/** Stands in for the app's config: the app's defaults, for the English trade site. */

import type { AppConfig as AppsConfig, Config } from "@/web/Config";
import { priceCheckDefault } from "@/web/price-check/default-settings";

/** What the pricing code reads from the config. */
type UsedConfig = Pick<
  Config,
  | "language"
  | "realm"
  | "preferredTradeSite"
  | "newTradeSite"
  | "accountName"
  | "widgets"
>;

const config: UsedConfig = {
  language: "en",
  realm: "pc-ggg",
  preferredTradeSite: "default",
  newTradeSite: false,
  accountName: "",
  widgets: [priceCheckDefault()],
};

export const AppConfig = ((type?: string) =>
  type
    ? config.widgets.find(({ wmType }) => wmType === type)
    : config) as typeof AppsConfig;

export const poeWebApi = () => "www.pathofexile.com";
