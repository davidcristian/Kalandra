/** What main and the browser extension share: where they meet, and what they send each other. */

/** The port of this computer where main waits for the extension. */
export const LINK_PORT = 28413;
export const LINK_PATH = "/browser-link";
/** The extension's ID, which the browser makes from the `key` in its manifest. */
export const EXTENSION_ID = "ogicfdehlhdchionbepebglopmhmebdi";

/** The trade site in each language that shares the sign-in of www.pathofexile.com. */
const LINKED_SITE = /^(?:www|ru|jp|de|es|br|fr)\.pathofexile\.com$/;

/** Returns whether a request to `host` can go through the browser. */
export function isLinkedSite(host: string): boolean {
  return LINKED_SITE.test(host);
}

/** A trade request that main asks the extension to send. */
export interface LinkRequest {
  id: number;
  url: string;
  method: string;
  body?: string;
  /** Whether it is one of the appraiser's searches, which no click started. The extension names those to the trade site. */
  isAppraiser?: boolean;
}

/** The trade site's answer to the request with the same `id`, or why there is none. */
export type LinkReply =
  | {
      id: number;
      status: number;
      headers: Record<string, string>;
      body: string;
    }
  | { id: number; error: string };

/** How the extension's `error` starts for an address that it does not request, so the trade site did not get the request. */
export const ADDRESS_ERROR = "AddressError:";

/** Returns whether the extension passes a header of the trade site's answer on, and main to the page. */
export function isPassedHeader(name: string): boolean {
  return /^(?:content-type|retry-after|x-rate-limit-[\w-]+)$/.test(name);
}

export interface BrowserLinkState {
  isConnected: boolean;
  /** Whether the browser is signed in to the trade site. Null before the first answer. */
  isSignedIn: boolean | null;
  /** Whether the app's own requests are signed in, in the built-in browser. The page then sends none through the browser. */
  isAppSignedIn: boolean;
}

export const NO_LINK: BrowserLinkState = {
  isConnected: false,
  isSignedIn: null,
  isAppSignedIn: false,
};

/** Sent to each page that connects, and to all of them when the state changes. */
export interface IpcBrowserLink {
  name: "MAIN->CLIENT::browser-link";
  payload: BrowserLinkState;
}

/**
 * Returns whether the trade site answered a signed-in request, from its `x-rate-limit-rules` header: `Ip` without a
 * sign-in, and `Account,Ip` with one (seen on 2026-12-28 and 2026-10-28). Null for an answer without the header.
 */
export function signedInFrom(rules: string | null | undefined): boolean | null {
  if (rules == null) return null;
  return rules
    .split(",")
    .some((rule) => rule.trim().toLowerCase() === "account");
}
