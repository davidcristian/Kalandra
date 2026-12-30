import { KEY_HEADER } from "../../ipc/page-link";
import type { HeaderSession, RunKey } from "../src/run-key";

type Listen = HeaderSession["webRequest"]["onBeforeSendHeaders"];

/** Stands in for Electron's session, whose last listener can change the headers of each request that its filter names. */
export class FakeHeaders implements HeaderSession {
  private schemes: string[] = [];
  private listener?: Parameters<Listen>[1];

  readonly webRequest = {
    onBeforeSendHeaders: (...[filter, listener]: Parameters<Listen>) => {
      this.schemes = filter.urls.map((url) => url.replace("*/*", ""));
      this.listener = listener;
    },
  };

  /** Returns the headers with which this kind of page, or none that Electron can name, sends a request. */
  sentTo(
    url: string,
    pageType: string | undefined,
  ): Record<string, string | undefined> {
    const requestHeaders = { accept: "*/*" };
    if (!this.listener || !this.schemes.some((start) => url.startsWith(start)))
      return requestHeaders;
    let sent: Record<string, string> | undefined;
    const webContents = pageType && { getType: () => pageType };
    this.listener(
      { url, requestHeaders, ...(webContents && { webContents }) },
      (answer) => {
        sent = answer.requestHeaders;
      },
    );
    // Electron keeps a request without an answer waiting
    if (!sent) throw new Error("The request got no answer");
    return sent;
  }
}

/** Returns the key that main adds to the requests of its windows. */
export function keyOfWindows(runKey: RunKey): string {
  const headers = new FakeHeaders();
  const page = "http://127.0.0.1:4321/";
  runKey.giveTo(headers, page);
  return headers.sentTo(page, "window")[KEY_HEADER] ?? "";
}
