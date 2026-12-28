import { computed, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { hotkeyActions } from "@/web/shortcut-actions";
import { boundButtons } from "./bindings";
import { startNavigation } from "./navigation";
import { BUTTON } from "./navigation-input";
import {
  heldButtons,
  isRecording,
  isStickMoved,
  POLL_MS,
  pressDetector,
  setPadsOfMain,
} from "./buttons";
import { getsFocusBack, pricesUse } from "./prices-use";

/** Tells main of each press of the buttons in the config, which runs its action, and starts the use of the overlay. */
export function startControllerActions(): void {
  startNavigation();
  Host.onEvent("MAIN->OVERLAY::controller-state", ({ pads }) => {
    setPadsOfMain(pads);
  });
  // As text, so a change of another setting does not restart the reading
  const bindings = computed(() =>
    Host.isElectron && AppConfig().controller.enabled
      ? JSON.stringify(
          hotkeyActions(AppConfig()).controller.map(({ buttons }) => buttons),
        )
      : "[]",
  );
  let timer: ReturnType<typeof setInterval> | undefined;
  watch(
    bindings,
    (text) => {
      clearInterval(timer);
      const buttons: number[][] = JSON.parse(text);
      if (buttons.length === 0) return;
      timer = setInterval(createReader(buttons), POLL_MS);
    },
    { immediate: true },
  );
}

/** Returns whether the buttons open a price check that a move of the mouse closes. */
function opensAutoHide(buttons: number[]): boolean {
  return hotkeyActions(AppConfig()).controller.some(
    (entry) =>
      String(entry.buttons) === String(buttons) &&
      entry.action.type === "copy-item" &&
      entry.action.target === "price-check" &&
      !entry.action.focusOverlay,
  );
}

/** Returns whether the buttons are part of the ones that switch to the overlay, where the price check stays open. */
function entersOverlay(buttons: number[]): boolean {
  return hotkeyActions(AppConfig()).controller.some(
    (entry) =>
      entry.action.type === "toggle-overlay" &&
      buttons.every((button) => entry.buttons.includes(button)),
  );
}

function readsScreen(buttons: number[]): boolean {
  const bound = boundButtons(AppConfig().controller, "read-screen");
  return String(bound) === String(buttons);
}

/** Hides the prices that show over the game, as main does for the Escape key: the same press closes their window there. */
function closeReading() {
  // With the focus, the navigation uses the button
  if (document.hasFocus() || getsFocusBack()) return;
  Host.selfDispatch({
    name: "MAIN->OVERLAY::close-reading",
    payload: undefined,
  });
}

function createReader(bindings: number[][]): () => void {
  const back = [BUTTON.back];
  const isBackBound = bindings.some(
    (buttons) => String(buttons) === String(back),
  );
  const detect = pressDetector(isBackBound ? bindings : [...bindings, back]);
  // While such a price check is open: the buttons that were down at the last reading
  let heldWhileOpen: Set<number> | null = null;

  return () => {
    const pads = heldButtons();
    const pressed = detect(pads);
    if (isRecording()) return;
    const held = pads.flat();
    // Once the player uses the overlay, its buttons no longer close the price check
    if (document.hasFocus()) heldWhileOpen = null;
    const wasHeld = heldWhileOpen;
    if (wasHeld) {
      const added = held.filter((button) => !wasHeld.has(button));
      if (isStickMoved() || (added.length > 0 && !entersOverlay(added))) {
        heldWhileOpen = null;
        Host.selfDispatch({
          name: "MAIN->OVERLAY::hide-exclusive-widget",
          payload: undefined,
        });
      } else {
        heldWhileOpen = new Set(held);
      }
    }
    for (const buttons of pressed) {
      if (buttons === back) {
        closeReading();
        continue;
      }
      // Main runs no action of the game while the overlay has the focus
      if (pricesUse.value && readsScreen(buttons)) {
        pricesUse.value.close();
        continue;
      }
      Host.sendEvent({
        name: "OVERLAY->MAIN::controller-press",
        payload: { buttons },
      });
      if (opensAutoHide(buttons)) heldWhileOpen = new Set(held);
    }
  };
}
