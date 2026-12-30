import type { BrowserLink } from "./browser-link";
import type { FileWriter } from "./host-files/FileWriter";
import type { GameLogWatcher } from "./host-files/GameLogWatcher";
import type { GameCapture } from "./windowing/GameCapture";
import type { TextReader } from "./windowing/TextReader";
import { type Logger, logRejection } from "./RemoteLogger";
import type { ServerEvents } from "./server";
import type { Shortcuts } from "./shortcuts/Shortcuts";
import type { XboxControllers } from "./shortcuts/XboxControllers";
import type { OverlayWindow } from "./windowing/OverlayWindow";

/** The services that use the `HostConfig` settings, as far as `passHostConfig()` calls them. */
export interface HostConfigServices {
  overlay: Pick<OverlayWindow, "updateOpts">;
  shortcuts: Pick<Shortcuts, "updateActions" | "updateDelay">;
  gameLogWatcher: Pick<GameLogWatcher, "restart">;
  fileWriter: Pick<FileWriter, "restart">;
  gameCapture: Pick<GameCapture, "update">;
  textReader: Pick<TextReader, "update">;
  xboxControllers: Pick<XboxControllers, "update">;
  browserLink: Pick<BrowserLink, "update">;
  logger: Pick<Logger, "write">;
}

/** Passes each `HostConfig` field of `CLIENT->MAIN::update-host-config` to the service that uses it. */
export function passHostConfig(
  server: Pick<ServerEvents, "onEventAnyClient">,
  services: HostConfigServices,
): void {
  const {
    overlay,
    shortcuts,
    gameLogWatcher,
    fileWriter,
    gameCapture,
    textReader,
    xboxControllers,
    browserLink,
  } = services;
  server.onEventAnyClient("CLIENT->MAIN::update-host-config", (cfg) => {
    overlay.updateOpts(cfg);
    shortcuts.updateActions(cfg);
    shortcuts.updateDelay(cfg.initialDelay);
    gameLogWatcher
      .restart(cfg.clientLog ?? "", cfg.readClientLog)
      .catch(logRejection(services.logger, "GameLogWatcher", "restart"));
    void fileWriter.restart(cfg.logItems, cfg.libraryOutputPath); // logs a failed write
    const readsText = cfg.expeditionPrices || cfg.currencyFlip;
    gameCapture.update(cfg.stashCapture || readsText);
    textReader.update(readsText, cfg.language, cfg.expeditionPrices);
    xboxControllers.update(cfg.controllerActions.length > 0);
    browserLink.update(cfg.browserLink);
  });
}
