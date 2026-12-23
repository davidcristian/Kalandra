import { computed, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { hotkeyActions } from "@/web/shortcut-actions";
import {
  heldButtons,
  isRecording,
  isStickMoved,
  POLL_MS,
  pressDetector,
} from "./buttons";

/** Watches the connected controllers for the buttons in the config, and tells main of each press, which runs its action. */
export function startControllerActions(): void {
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

function createReader(bindings: number[][]): () => void {
  const detect = pressDetector(bindings);
  // While such a price check is open: the buttons that were down at the last reading
  let heldWhileOpen: Set<number> | null = null;

  return () => {
    const pads = heldButtons();
    const pressed = detect(pads);
    if (isRecording()) return;
    const held = pads.flat();
    const wasHeld = heldWhileOpen;
    if (wasHeld) {
      if (isStickMoved() || held.some((button) => !wasHeld.has(button))) {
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
      Host.sendEvent({
        name: "OVERLAY->MAIN::controller-press",
        payload: { buttons },
      });
      if (opensAutoHide(buttons)) heldWhileOpen = new Set(held);
    }
  };
}
