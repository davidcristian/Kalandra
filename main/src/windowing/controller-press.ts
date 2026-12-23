import { READ_SCREEN_TARGET } from "../../../ipc/screen-reading";
import type { ServerEvents } from "../server";

/** Handles a press of the controller buttons as one of the hotkey: while the game is active, and once per press. */
export function passControllerPress(
  server: Pick<ServerEvents, "onEventAnyClient" | "sendEventTo">,
  game: { readonly isActive: boolean },
  capture: { allowOnce: () => boolean },
): void {
  server.onEventAnyClient("OVERLAY->MAIN::controller-press", () => {
    if (!game.isActive || !capture.allowOnce()) return;
    server.sendEventTo("broadcast", {
      name: "MAIN->CLIENT::widget-action",
      payload: { target: READ_SCREEN_TARGET },
    });
  });
}
