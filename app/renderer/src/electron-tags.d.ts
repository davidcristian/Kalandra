import type { IframeHTMLAttributes } from "vue";

declare module "vue" {
  interface GlobalComponents {
    /** Electron's tag for a page inside the app. */
    webview: new () => { $props: IframeHTMLAttributes };
  }
}
