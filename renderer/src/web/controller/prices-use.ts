/** What the pricing features tell the navigation of a controller. */

import { shallowRef } from "vue";

/** Marks the layers with the prices, whose buttons are the only ones that the controller reaches while `pricesUse` is set. */
const LAYER = "[data-controller-prices]";
/** The page can hear of the focus a little later than of the end of the copy. */
const FOCUS_BACK_MS = 300;
/** How far, in pixels, the mouse can be from the place it was sent to. */
const ROUNDING_PX = 3;

/** What the back button and the button of the hotkey do. */
export interface PricesUse {
  back: () => void;
  close: () => void;
}

/** Set while a controller uses only the prices, and nothing else in the overlay. */
export const pricesUse = shallowRef<PricesUse | null>(null);

export function isReachable(element: Element): boolean {
  return pricesUse.value === null || element.closest(LAYER) !== null;
}

let copies = 0;
let backUntil = 0;
let sentTo: { x: number; y: number } | null = null;

/** Notes that the game gets the focus to copy an item, and where main puts the mouse for it. */
export function startCopy(place: { x: number; y: number } | null): void {
  copies += 1;
  sentTo = place;
}

export function endCopy(): void {
  copies = Math.max(0, copies - 1);
  backUntil = Date.now() + FOCUS_BACK_MS;
}

/** Returns whether the game has the focus only for a moment, to copy an item. */
export function isCopying(): boolean {
  return copies > 0;
}

/** Returns whether the page gets the focus back by itself. */
export function getsFocusBack(): boolean {
  return isCopying() || Date.now() < backUntil;
}

/** Returns whether the mouse is where main put it, so the user did not move it. */
export function isSentMouse(x: number, y: number): boolean {
  return (
    sentTo !== null &&
    Math.abs(x - sentTo.x) <= ROUNDING_PX &&
    Math.abs(y - sentTo.y) <= ROUNDING_PX
  );
}
