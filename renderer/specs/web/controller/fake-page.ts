import { vi } from "vitest";
import type { Box } from "@/web/controller/nearest";

/** An element with a place on the page, for Node, which has no elements. It writes each event it gets to `events`. */
export class FakeElement extends EventTarget {
  tagName = "BUTTON";
  tabIndex = 0;
  type = "";
  value = "";
  min = "";
  max = "";
  step = "";
  overflowY = "visible";
  scrollHeight = 0;
  clientHeight = 0;
  scrollTop = 0;
  isConnected = true;
  disabled = false;
  parentElement: FakeElement | null = null;
  attributes = new Set<string>();

  constructor(
    private page: FakePage,
    public name: string,
    public box: Box,
  ) {
    super();
  }

  dispatchEvent(event: Event): boolean {
    const button = (event as MouseEvent).button;
    this.page.events.push(
      `${event.type}${button ? ` ${button}` : ""} ${this.name}`,
    );
    return super.dispatchEvent(event);
  }

  click() {
    this.dispatchEvent(new Event("click"));
  }

  /** The element or a parent with the attribute, for a selector such as `[name]`. */
  closest(selector: string): FakeElement | null {
    return this.attributes.has(selector.slice(1, -1))
      ? this
      : (this.parentElement?.closest(selector) ?? null);
  }

  querySelector(selector: string): FakeElement | null {
    return (
      this.page.elements.find(
        (element) =>
          element !== this &&
          this.contains(element) &&
          element.attributes.has(selector.slice(1, -1)),
      ) ?? null
    );
  }

  focus() {
    this.page.activeElement = this;
  }

  blur() {
    this.page.activeElement = null;
  }

  contains(other: FakeElement | null): boolean {
    for (let at = other; at; at = at.parentElement)
      if (at === this) return true;
    return false;
  }

  checkVisibility() {
    return true;
  }

  getBoundingClientRect() {
    const { left, top, right, bottom } = this.box;
    return {
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
    };
  }

  scrollIntoView() {
    this.page.scrolledTo = this.name;
  }

  scrollBy({ top }: { top: number }) {
    this.scrollTop += top;
  }

  setAttribute(name: string) {
    this.attributes.add(name);
  }

  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
}

/** A page of fake elements in place of `document`. The one added last is on top. */
export class FakePage extends EventTarget {
  elements: FakeElement[] = [];
  events: string[] = [];
  activeElement: FakeElement | null = null;
  body = new FakeElement(this, "body", {
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
  });

  documentElement = new FakeElement(this, "html", this.body.box);
  isFocused = true;
  isPopupOpen = false;
  scrolledTo = "";
  private listeners: Parameters<EventTarget["addEventListener"]>[1][] = [];

  add(
    name: string,
    [left, top, width = 80, height = 20]: number[],
    props: Partial<FakeElement> = {},
  ): FakeElement {
    const box = { left, top, right: left + width, bottom: top + height };
    const element = new FakeElement(this, name, box);
    this.elements.push(Object.assign(element, props));
    return element;
  }

  remove(element: FakeElement) {
    element.isConnected = false;
    this.elements = this.elements.filter((other) => other !== element);
  }

  addEventListener(...args: Parameters<EventTarget["addEventListener"]>) {
    this.listeners.push(args[1]);
    super.addEventListener(...args);
  }

  /** Calls the listeners as for a real mouse, whose events have an `isTrusted` that no script can set. */
  moveMouse(screenX: number) {
    for (const listener of this.listeners) {
      if (typeof listener !== "function") continue;
      const move: Partial<MouseEvent> = {
        type: "mousemove",
        isTrusted: true,
        screenX,
        screenY: 0,
      };
      listener(move as Event);
    }
  }

  hasFocus() {
    return this.isFocused;
  }

  querySelectorAll(selector: string) {
    return this.elements.filter(
      ({ tagName, attributes }) =>
        selector === "*" ||
        attributes.has("data-controller-stop") ||
        (tagName !== "DIV" && !attributes.has("data-controller-click")),
    );
  }

  querySelector() {
    return this.isPopupOpen ? this.body : null;
  }

  elementFromPoint(x: number, y: number) {
    return (
      this.elements.findLast(
        ({ box }) =>
          x >= box.left && x < box.right && y >= box.top && y < box.bottom,
      ) ?? null
    );
  }

  /** Whether the page hides the cursor of the mouse. */
  get hidesMouse() {
    return this.documentElement.attributes.has("data-controller-in-use");
  }

  /** The name of the element under the cursor. */
  get cursor() {
    return this.elements.find(({ attributes }) =>
      attributes.has("data-controller-cursor"),
    )?.name;
  }
}

/** Puts a fake page in place of the browser's. */
export function openPage(): FakePage {
  const page = new FakePage();
  vi.stubGlobal("document", page);
  vi.stubGlobal("getComputedStyle", (element: FakeElement) => element);
  vi.stubGlobal(
    "MouseEvent",
    class extends Event {
      button: number;
      constructor(type: string, options: MouseEventInit) {
        super(type, options);
        this.button = options.button ?? 0;
      }
    },
  );
  return page;
}
