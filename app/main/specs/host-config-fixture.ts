import type { HostConfig } from "../../ipc/types";

/** The settings of a page. Every switch is off and every text differs, so a field passed to the wrong place shows. */
export const CONFIG: HostConfig = {
  shortcuts: [{ shortcut: "F5", action: { type: "toggle-overlay" } }],
  restoreClipboard: false,
  clientLog: "D:/Games/Path of Exile 2/logs/Client.txt",
  controllerActions: [],
  stashScroll: false,
  overlayKey: "Alt + Q",
  logKeys: false,
  windowTitle: "Path of Exile 2",
  readClientLog: false,
  logItems: false,
  libraryOutputPath: "D:/Library",
  initialDelay: 120,
  alwaysShowOverlay: false,
  hideOverlayOnBlur: false,
  stashCapture: false,
  expeditionPrices: false,
  currencyFlip: false,
  language: "ko",
  browserLink: false,
};
