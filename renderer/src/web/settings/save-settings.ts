import {
  AppConfig,
  pushHostConfig,
  saveConfig,
  updateConfig,
  type Config,
} from "@/web/Config";
import type { Widget } from "@/web/overlay/interfaces";
import { findWidget } from "./utils";

/** Applies the Settings window's edited copy, hides the window and sends the config to main. */
export function saveSettings(copy: Config, hideWindow: () => void) {
  updateConfig(copy);
  // saveConfig() sends nothing while an exclusive widget, such as this window, is shown
  hideWindow();
  saveConfig();
  pushHostConfig();
}

/** Applies the edited copy and sends it to main, while the Settings window stays as it is. */
export function applySettings(copy: Config) {
  // The copy has the window's own state from when it opened
  const settings = findWidget("settings", AppConfig());
  const withSettings = (state: Partial<Widget>): Config => ({
    ...copy,
    widgets: copy.widgets.map((widget) =>
      settings && widget.wmType === "settings"
        ? { ...settings, ...state }
        : widget,
    ),
  });
  updateConfig(withSettings({}));
  // The file has the window closed, as saveConfig() needs it
  saveConfig(withSettings({ wmWants: "hide" }));
  pushHostConfig();
}
