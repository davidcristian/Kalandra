/** Stands in for the app's main process: it sends the requests, and writes the log to the browser's console. */

import { type BrowserLinkState, NO_LINK } from "@ipc/browser-link";
import type { IpcEvent } from "@ipc/types";
import { askTradeSite } from "../trade-site.ts";

/** Kalandra's price files. The manifest names their folder, and the trade site's, too. */
const PRICE_FILE = /^https:\/\/kalandra\.ashoal\.com\/prices\/[a-z0-9]+\.json$/;

async function proxy(
  hostAndPath: string,
  init?: RequestInit,
): Promise<Response> {
  const url = new URL(`https://${hostAndPath}`);
  if (!PRICE_FILE.test(url.origin + url.pathname)) {
    return await askTradeSite(url, "kalandra-web", init);
  }
  return await fetch(url, { ...init, credentials: "omit", redirect: "error" });
}

function sendEvent(event: IpcEvent): void {
  if (event.name === "CLIENT->MAIN::log-entry") {
    console.warn(event.payload.message);
  }
}

/** The extension is the link itself, so its own requests need none. */
const browserLink: { value: BrowserLinkState } = { value: NO_LINK };

export const Host = { proxy, sendEvent, browserLink };
