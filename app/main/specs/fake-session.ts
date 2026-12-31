import type { RequestSession } from "../src/windowing/web-view";

type Listen = RequestSession["webRequest"]["onBeforeRequest"];

/** Stands in for Electron's session: passes a request to the listener when its type matches, and sends it if none does. */
export class FakeSession implements RequestSession {
  private types: string[] = [];
  private listener?: Parameters<Listen>[1];

  readonly webRequest = {
    onBeforeRequest: (...[filter, listener]: Parameters<Listen>) => {
      this.types = filter.urls.includes("<all_urls>") ? filter.types : [];
      this.listener = listener;
    },
  };

  /** Returns whether the session sends a request of this kind of page, or of none that Electron can name. */
  sends(
    pageType: string | undefined,
    url: string,
    resourceType = "mainFrame",
  ): boolean {
    if (!this.listener || !this.types.includes(resourceType)) return true;
    let answered: boolean | undefined;
    this.listener(
      { url, ...(pageType && { webContents: { getType: () => pageType } }) },
      ({ cancel }) => {
        answered = !cancel;
      },
    );
    // Electron keeps a request without an answer waiting
    if (answered === undefined) throw new Error("The request got no answer");
    return answered;
  }
}
