/**
 * Clicks what the user clicks with Ctrl held on a Mac. Chromium sends only `contextmenu` for it there, and Ctrl is the
 * key that keeps the price check open: https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/input/mouse_event_manager.cc
 */
export function clickWithCtrlOnMac(page: EventTarget, userAgent: string) {
  if (!userAgent.includes("Macintosh")) return;
  page.addEventListener(
    "contextmenu",
    (e) => {
      const press = e as MouseEvent;
      // A press of the right button has its own number
      if (!press.ctrlKey || press.button !== 0) return;
      press.preventDefault();
      press.stopPropagation();
      press.target?.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          composed: true,
          detail: 1,
          clientX: press.clientX,
          clientY: press.clientY,
        }),
      );
    },
    { capture: true },
  );
}
