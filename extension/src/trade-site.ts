/** Sends the requests to the trade site, with the browser's own sign-in there. */

import { isLinkedSite } from "@ipc/browser-link";

export type TradeKind = "SEARCH" | "EXCHANGE" | "FETCH";

/** The only paths of the trade site that the extension requests. */
const PATHS: Array<[TradeKind, RegExp]> = [
  ["SEARCH", /^\/api\/trade2\/search\/[^/]+$/],
  ["EXCHANGE", /^\/api\/trade2\/exchange\/[^/]+$/],
  ["FETCH", /^\/api\/trade2\/fetch\/[\w,-]+$/],
];

/** What asks the trade site: the app through its link, or the pricing code of the website. The site reads it in `X-Kalandra`. */
export type Asker = "extension" | "kalandra-web";

/** The pricing code or the app asked for an address that the extension does not request. */
export class AddressError extends Error {
  override name = "AddressError";
}

/** Returns what an address of the trade site is for, or null for any other address. */
export function tradeKind(url: URL): TradeKind | null {
  if (url.protocol !== "https:" || !isLinkedSite(url.host)) return null;
  return PATHS.find(([, path]) => path.test(url.pathname))?.[0] ?? null;
}

/** Sends a request to one of those addresses, and names `asker` as its sender. */
export async function askTradeSite(
  url: URL,
  asker: Asker,
  init: RequestInit = {},
): Promise<Response> {
  if (tradeKind(url) === null) {
    throw new AddressError(`The extension does not request ${url.href}`);
  }
  const headers = new Headers(init.headers);
  // A browser sends its own User-Agent, so this names what asks
  headers.set("X-Kalandra", asker);
  // The cookies are the player's sign-in, with which the site allows more searches. No code here can read them
  return await fetch(url, {
    ...init,
    headers,
    credentials: "include",
    redirect: "error",
  });
}
