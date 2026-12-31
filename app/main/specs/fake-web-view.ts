import { EventEmitter } from "node:events";
import type { WebViewPage } from "../src/windowing/web-view";

/** Stands in for the `WebContents` of a `<webview>`, with the events that Electron 44 emitted in a run. */
export class FakeWebView extends EventEmitter implements WebViewPage {
  shown = "https://www.pathofexile.com/trade2";

  /** What Electron calls for a new `src` of the element. */
  async loadURL(url: string) {
    this.shown = url;
  }

  /** Opens an address as a link or a script of the page does. */
  pageOpens(url: string) {
    let isPrevented = false;
    const event = {
      preventDefault: () => {
        isPrevented = true;
      },
    };
    this.emit("will-navigate", event, url);
    if (!isPrevented) this.shown = url;
  }
}
