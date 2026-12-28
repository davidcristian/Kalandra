/** Stands in for the app's main process: it sends the requests, and writes the log to the browser's console. */

import type { IpcEvent } from "@ipc/types";

/** The only addresses that the extension requests. The manifest names their folders too. */
const ALLOWED = [
  /^https:\/\/www\.pathofexile\.com\/api\/trade2\/search\/[^/]+$/,
  /^https:\/\/www\.pathofexile\.com\/api\/trade2\/fetch\/[\w,-]+$/,
  /^https:\/\/kalandra\.ashoal\.com\/prices\/[a-z0-9]+\.json$/,
];

/** The pricing code asked for an address that is not in the list. */
export class AddressError extends Error {
  override name = "AddressError";
}

async function proxy(
  hostAndPath: string,
  init?: RequestInit,
): Promise<Response> {
  const url = new URL(`https://${hostAndPath}`);
  if (!ALLOWED.some((allowed) => allowed.test(url.origin + url.pathname))) {
    throw new AddressError(`The extension does not request ${url.href}`);
  }
  // Without cookies the trade site does not get the player's sign-in
  return await fetch(url, { ...init, credentials: "omit", redirect: "error" });
}

function sendEvent(event: IpcEvent): void {
  if (event.name === "CLIENT->MAIN::log-entry") {
    console.warn(event.payload.message);
  }
}

export const Host = { proxy, sendEvent };
