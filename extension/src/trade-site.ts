/** Sends the requests to the trade site, with the browser's own sign-in there. */

import { isLinkedSite } from "@ipc/browser-link";
import { isLeague } from "./messages.ts";

export type TradeKind = "SEARCH" | "EXCHANGE" | "FETCH";

/** The only paths of the trade site that the extension requests: a kind, and a league or the IDs of listings. */
const PATH = /^\/api\/trade2\/(search|exchange|fetch)\/([^/]+)$/;
const LISTING_IDS = /^[\w,-]+$/;

/** Returns whether a part of a path is the name of a league as `encodeURIComponent()` writes it. */
function isLeaguePart(part: string): boolean {
  try {
    const name = decodeURIComponent(part);
    return isLeague(name) && encodeURIComponent(name) === part;
  } catch {
    return false; // A percent sign without its two digits
  }
}

/**
 * What asks the trade site: the app through its link, the app's appraiser, or the pricing code of the website. The site
 * reads it in `X-Kalandra`.
 */
export type Asker = "extension" | "extension-appraiser" | "kalandra-web";

/**
 * The pricing code or the app asked for an address that the extension does not request. The app finds the name in a reply by
 * `ADDRESS_ERROR`, and then sends the request itself.
 */
export class AddressError extends Error {
  override name = "AddressError";
}

/** Returns what an address of the trade site is for, or null for any other address. */
export function tradeKind(url: URL): TradeKind | null {
  if (url.protocol !== "https:" || !isLinkedSite(url.host)) return null;
  if (url.username !== "" || url.password !== "") return null;
  const [, kind, name] = PATH.exec(url.pathname) ?? [];
  const query = [...url.searchParams.keys()].join();
  if (kind === "fetch") {
    return LISTING_IDS.test(name) && query === "query" ? "FETCH" : null;
  }
  if (kind === undefined || query !== "" || !isLeaguePart(name)) return null;
  return kind === "search" ? "SEARCH" : "EXCHANGE";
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
