/** Lets the player use the overlay with a controller: the directions move a cursor, and buttons click there. */

import { computed, watch } from "vue";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { settingsDraft } from "@/web/settings/draft";
import { connectedPads, isRecording, POLL_MS } from "./buttons";
import {
  clearCursor,
  clickTarget,
  closePopup,
  cursorElement,
  hover,
  moveCursor,
  restartCursor,
  scrollAtCursor,
  sendMouse,
} from "./cursor";
import "./cursor.css";
import { asField, changeField, type Field, isTextField } from "./field-edit";
import { BUTTON, navigationReader } from "./navigation-input";
import type { Direction } from "./nearest";
import { getsFocusBack, isSentMouse, pricesUse } from "./prices-use";

/** How far a stick that is all the way down scrolls in one reading of 16 ms, in pixels. */
const SCROLL_SPEED = 16;

/** Reads the controllers while the setting is on, and uses them while the page has the focus, as a keyboard would. */
export function startNavigation(): void {
  // Also from the tick in the Settings window, whose Save button the player then reaches with the controller
  const isEnabled = computed(
    () =>
      AppConfig().controller.enabled ||
      (settingsDraft.copy.value?.controller.enabled ?? false),
  );
  let stop = () => {};
  watch(
    isEnabled,
    (enabled) => {
      stop();
      stop = enabled ? navigate() : () => {};
    },
    { immediate: true },
  );
}

function navigate(): () => void {
  let read = navigationReader();
  let wasUsed = false;
  let usedPrices: typeof pricesUse.value = null;
  // The number or choice that the directions change at the moment
  let editing: Field | null = null;
  // The element that got a press of the mouse button and waits for its release
  let pressedOn: Element | null = null;

  function finishEditing() {
    const field = editing;
    editing = null;
    field?.removeAttribute("data-controller-edit");
    // A select already sent its change with each choice
    if (field?.tagName === "INPUT") {
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
    blurField();
  }

  function reset() {
    finishEditing();
    pressedOn = null;
    clearCursor();
    read = navigationReader();
  }

  function step(direction: Direction) {
    if (pressedOn) return;
    if (editing?.isConnected) {
      changeField(editing, direction);
      return;
    }
    finishEditing();
    moveCursor(direction);
  }

  function press() {
    if (editing) return;
    const element = cursorElement();
    if (!element) {
      // The first press shows the cursor
      moveCursor("down");
      return;
    }
    pressedOn = element;
    sendMouse(element, "mousedown");
  }

  function release() {
    if (editing) {
      finishEditing();
      return;
    }
    const element = pressedOn;
    pressedOn = null;
    if (!element) return;
    sendMouse(element, "mouseup");
    if (element !== cursorElement()) return;
    editing = asField(element);
    if (editing || isTextField(element)) {
      (element as HTMLElement).focus();
      editing?.setAttribute("data-controller-edit", "");
    } else {
      clickTarget(element).click();
      // After the click, since a press of the mouse closes a menu that opens under the mouse
      if (element === cursorElement()) hover(element);
    }
  }

  function goBack() {
    if (editing || isTextField(document.activeElement ?? document.body)) {
      finishEditing();
      return;
    }
    if (closePopup()) return;
    if (pricesUse.value) {
      pricesUse.value.back();
      return;
    }
    clearCursor();
    Host.sendEvent({ name: "OVERLAY->MAIN::focus-game", payload: undefined });
  }

  function clearField() {
    const element = cursorElement();
    if (!element || editing) return;
    sendMouse(element, "mousedown", { button: 2 });
    sendMouse(element, "contextmenu", { button: 2 });
    blurField();
  }

  const timer = setInterval(() => {
    if (!document.hasFocus() || isRecording()) {
      if (getsFocusBack()) return;
      if (wasUsed) reset();
      wasUsed = false;
      return;
    }
    wasUsed = true;
    if (usedPrices !== pricesUse.value) {
      usedPrices = pricesUse.value;
      if (usedPrices) restartCursor();
    } else if (usedPrices) {
      cursorElement();
    }
    const input = read(connectedPads());
    if (input.step) step(input.step);
    if (input.scroll !== 0) scrollAtCursor(input.scroll * SCROLL_SPEED);
    if (input.pressed.includes(BUTTON.click)) press();
    // At the release, so the game does not get the end of a press that gives it the focus
    if (input.released.includes(BUTTON.click)) release();
    if (input.released.includes(BUTTON.clear)) clearField();
    if (input.released.includes(BUTTON.back)) goBack();
  }, POLL_MS);

  let mouseAt: string | null = null;
  const useMouse = (event: MouseEvent) => {
    // The cursor sends moves of its own, and a browser can send one for a mouse that did not move
    if (!event.isTrusted) return;
    const at = `${event.screenX},${event.screenY}`;
    const isMoved = mouseAt !== null && mouseAt !== at;
    if (isMoved && !isSentMouse(event.screenX, event.screenY)) clearCursor();
    mouseAt = at;
  };
  document.addEventListener("mousemove", useMouse);
  return () => {
    clearInterval(timer);
    document.removeEventListener("mousemove", useMouse);
    reset();
  };
}

function blurField(): void {
  const active = document.activeElement;
  if (active && (asField(active) || isTextField(active))) {
    (active as HTMLElement).blur();
  }
}
