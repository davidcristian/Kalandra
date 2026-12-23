/** The place in the page that a controller points at, and the mouse events that a mouse there would send. */

import { type Box, type Direction, nearestIn } from "./nearest";
import { isReachable, pricesUse } from "./prices-use";

/** The button in a stop that a press there clicks. It is no stop of its own. */
const INNER = "[data-controller-click]";
/** Everything that a click changes or that shows more under the mouse. */
const STOPS =
  "button:not([data-controller-click]), input, select, textarea, a[href], [role=button], .cursor-pointer, [data-controller-stop]";
/** Marks the element for the styles. An attribute, since Vue writes the class of an element again when it changes. */
const CURSOR = "data-controller-cursor";
/** Marks the page while the cursor shows, which hides that of the mouse. */
const IN_USE = "data-controller-in-use";

let current: Element | null = null;
/** Where the cursor was last, which is where it starts again when its element is gone. */
let place: Box | null = null;
/** The elements that a mouse would be over, from the inner one to the page. */
let hovered: Element[] = [];

function isShown(element: Element): boolean {
  if (!element.isConnected) return false;
  if ((element as HTMLButtonElement).disabled) return false;
  const { width, height } = element.getBoundingClientRect();
  return (
    width > 0 &&
    height > 0 &&
    element.checkVisibility({ visibilityProperty: true })
  );
}

/** Returns whether the element is a list or page that scrolls when its content is too long. */
function isScroller(element: Element): boolean {
  return ["auto", "scroll"].includes(getComputedStyle(element).overflowY);
}

/** Returns the closest scroller around the element. */
function scrollerOf(element: Element): Element | null {
  return withParents(element.parentElement).find(isScroller) ?? null;
}

function middleOf(box: Box): { clientX: number; clientY: number } {
  return {
    clientX: (box.left + box.right) / 2,
    clientY: (box.top + box.bottom) / 2,
  };
}

/** Returns whether a mouse could point at the element: no other element covers it, and it is not scrolled away. */
function isOnTop(element: Element): boolean {
  const { clientX, clientY } = middleOf(element.getBoundingClientRect());
  const top = document.elementFromPoint(clientX, clientY);
  return element.contains(top);
}

/** Returns the element under the cursor, or null when there is none or it is gone. Among the prices, the nearest one replaces it. */
export function cursorElement(): Element | null {
  if (current && !isShown(current)) {
    clearCursor();
    if (pricesUse.value) moveCursor("down");
  }
  return current;
}

/** Returns what a press on the element clicks. */
export function clickTarget(element: Element): HTMLElement {
  return (element.querySelector(INNER) ?? element) as HTMLElement;
}

/** Moves the cursor to the first element, wherever it was before. */
export function restartCursor(): void {
  clearCursor();
  place = null;
  moveCursor("down");
}

/** Sends a mouse event to the element, at its middle. */
export function sendMouse(
  element: Element,
  type: string,
  options: MouseEventInit = {},
): void {
  element.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      ...middleOf(element.getBoundingClientRect()),
      ...options,
    }),
  );
}

function withParents(element: Element | null): Element[] {
  const all: Element[] = [];
  for (let at = element; at; at = at.parentElement) all.push(at);
  return all;
}

/** Sends what a mouse sends that comes over the element, which opens a menu or shows the item of a listing. */
export function hover(element: Element): void {
  const entered = withParents(element);
  leave(entered);
  for (const parent of entered.toReversed()) {
    if (!hovered.includes(parent)) {
      sendMouse(parent, "mouseenter", { bubbles: false });
    }
  }
  hovered = entered;
}

/** Sends what a mouse sends that leaves each element under it but these. */
function leave(kept: Element[]): void {
  for (const element of hovered) {
    if (!kept.includes(element)) {
      sendMouse(element, "mouseleave", { bubbles: false });
    }
  }
  hovered = hovered.filter((element) => kept.includes(element));
}

/** Closes the open menu or tooltip as a press beside it does, and returns whether there was one. */
export function closePopup(): boolean {
  const isOpen = document.querySelector("[data-tippy-root]");
  if (!isOpen) return false;
  leave([]);
  document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  return true;
}

function setCursor(next: Element | null): void {
  current?.removeAttribute(CURSOR);
  current = next;
  leave(withParents(next));
  if (!next) {
    document.documentElement.removeAttribute(IN_USE);
    return;
  }
  document.documentElement.setAttribute(IN_USE, "");
  next.setAttribute(CURSOR, "");
  next.scrollIntoView({ block: "nearest" });
  place = next.getBoundingClientRect();
  // An open menu closes at a move outside it
  sendMouse(next, "mousemove");
}

/** Takes the cursor away, such as when the player uses the mouse. The next step starts from its place. */
export function clearCursor(): void {
  if (!current) return;
  if (isShown(current)) place = current.getBoundingClientRect();
  setCursor(null);
}

/** Moves the cursor to the nearest element in the direction. Without a cursor, shows it at its last place or the first element. */
export function moveCursor(direction: Direction): void {
  const from = cursorElement();
  const stops = [...document.querySelectorAll(STOPS)].filter(
    (element) => element !== from && isReachable(element) && isShown(element),
  );
  if (!from) {
    showCursor(stops.filter(isOnTop));
    return;
  }
  const origin = from.getBoundingClientRect();
  const pick = (elements: Element[]) =>
    elements[
      nearestIn(
        direction,
        origin,
        elements.map((element) => element.getBoundingClientRect()),
      )
    ];
  // The rows of a list come before what is around it, also the ones that are scrolled away. To the side, only the same row
  const scroller = scrollerOf(from);
  const isSideways = direction === "left" || direction === "right";
  const inList = stops.filter((element) => {
    if (!scroller || scrollerOf(element) !== scroller) return false;
    const { top, bottom } = element.getBoundingClientRect();
    return !isSideways || (top < origin.bottom && bottom > origin.top);
  });
  const next = pick(inList) ?? pick(stops.filter(isOnTop));
  if (next) setCursor(next);
}

function showCursor(stops: Element[]): void {
  const last = place && middleOf(place);
  if (!last) {
    // The close button of a window comes first in it, and is out of the tab order
    const first =
      stops.find((element) => (element as HTMLElement).tabIndex >= 0) ??
      stops.at(0);
    if (first) setCursor(first);
    return;
  }
  let nearest: Element | null = null;
  let lowest = Infinity;
  for (const element of stops) {
    const { clientX, clientY } = middleOf(element.getBoundingClientRect());
    const distance = Math.hypot(clientX - last.clientX, clientY - last.clientY);
    if (distance < lowest) {
      lowest = distance;
      nearest = element;
    }
  }
  if (nearest) setCursor(nearest);
}

/** Scrolls the list around the cursor, or else the first one that the page shows. */
export function scrollAtCursor(pixels: number): void {
  const canScroll = (element: Element) =>
    element.scrollHeight > element.clientHeight && isScroller(element);
  const scroller =
    withParents(cursorElement()).find(canScroll) ??
    [...document.querySelectorAll("*")].find(
      (element) => canScroll(element) && isShown(element),
    );
  scroller?.scrollBy({ top: pixels });
}
