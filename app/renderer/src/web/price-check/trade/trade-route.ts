/**
 * Sends each trade request with one of two sign-ins, the app's own or the browser's, and keeps the limits of each. The
 * trade site allows a signed-in account more searches, and blocks an address for up to an hour that sends too many.
 */

import { shallowReactive } from "vue";
import { isLinkedSite, NO_LINK, signedInFrom } from "@ipc/browser-link";
import { NOT_SENT_HEADER, type RequestSender } from "@ipc/request-sender";
import { Host } from "@/web/background/IPC";
import {
  adjustRateLimits,
  preventQueueCreation,
  RATE_LIMIT_RULES,
  startLimits,
} from "./common";
import { RateLimiter } from "./RateLimiter";
import { tradeApi } from "./search-site";

type TradeRequestKind = keyof typeof RATE_LIMIT_RULES;
/** What asks for a request. Only a request of `main`, which the user started, can go through the browser. */
export type TradeSender = Exclude<RequestSender, "browser">;

/** The status of a request that needs a sign-in. The answer has no `x-rate-limit-rules`. */
const NEEDS_SIGN_IN = 401;
/** How long the app sends its own requests after a browser turned out not to be signed in. */
const RECHECK_MS = 60_000;

const BROWSER_LIMITS = startLimits();
/** The limits that the trade site set, and not the ones that Kalandra starts with. */
const knownLimits = new WeakSet<Set<RateLimiter>>();
/** Whether the app's own requests are signed in, in the built-in browser. Null before the first answer. */
const isAppSignedIn = shallowReactive<Record<TradeRequestKind, boolean | null>>(
  { SEARCH: null, EXCHANGE: null, FETCH: null },
);
let recheckAt = 0;

/**
 * Returns whether the user's next request goes through the browser. The app's own first request shows whether its sign-in
 * works, and brings the limits that the searches of the browser count against too.
 */
function usesBrowser(kind: TradeRequestKind): boolean {
  const { isConnected, isSignedIn } = Host.browserLink.value;
  if (!isConnected || isAppSignedIn[kind] !== false) return false;
  if (!isLinkedSite(tradeApi().host)) return false;
  return isSignedIn !== false || Date.now() >= recheckAt;
}

/** Returns the limits that the next request of a kind waits for. */
export function tradeLimits(
  kind: TradeRequestKind,
  sender: TradeSender = "main",
): Set<RateLimiter> {
  return sender === "main" && usesBrowser(kind)
    ? BROWSER_LIMITS[kind]
    : RATE_LIMIT_RULES[kind];
}

/**
 * Returns whether a request of a kind waits because the site allows no more now. Until the first answer brings the limits,
 * the second of two requests waits for it, which is no limit of the site.
 */
export function isRateLimited(kind: TradeRequestKind): boolean {
  const limits = tradeLimits(kind);
  const isWaiting = Array.from(limits).some(({ queue }) => queue.value > 0);
  return isWaiting && knownLimits.has(limits);
}

/** Counts a request against the limits of the other sign-in, since the trade site also counts by address. */
function countAlso(limits: Set<RateLimiter>): void {
  if (!knownLimits.has(limits)) return;
  for (const limiter of limits) limiter.addHits(1);
}

/** Notes that the sender of a request is not signed in. */
function noteRefusal(kind: TradeRequestKind, isBrowser: boolean): void {
  if (!isBrowser) {
    isAppSignedIn[kind] = false;
    return;
  }
  Host.browserLink.value = { ...Host.browserLink.value, isSignedIn: false };
  recheckAt = Date.now() + RECHECK_MS;
}

/** Sends a request to `<path>` of the trade site's API when its limits allow it. */
export async function sendTradeRequest(
  kind: TradeRequestKind,
  path: string,
  init?: RequestInit,
  sender: TradeSender = "main",
): Promise<Response> {
  const limits = tradeLimits(kind, sender);
  const isBrowser = limits === BROWSER_LIMITS[kind];
  const api = tradeApi();
  await RateLimiter.waitMulti(limits);
  const response = await Host.proxy(
    `${api.host}${api.path}/${path}`,
    init,
    isBrowser ? "browser" : sender,
  );
  if (isBrowser && response.headers.has(NOT_SENT_HEADER)) {
    // The browser closed, and main's message about it is still on its way
    Host.browserLink.value = NO_LINK;
    preventQueueCreation([{ count: 1, limiters: RATE_LIMIT_RULES[kind] }]);
    return await sendTradeRequest(kind, path, init, sender);
  }
  countAlso(isBrowser ? RATE_LIMIT_RULES[kind] : BROWSER_LIMITS[kind]);
  adjustRateLimits(limits, response.headers);
  if (response.status === NEEDS_SIGN_IN) {
    noteRefusal(kind, isBrowser);
    // The site did not search, so the browser can still send the user's request
    const canRetry = !isBrowser && sender === "main" && usesBrowser(kind);
    return canRetry
      ? await sendTradeRequest(kind, path, init, sender)
      : response;
  }
  const isSignedIn = signedInFrom(response.headers.get("x-rate-limit-rules"));
  if (isSignedIn === null) return response;
  knownLimits.add(limits);
  if (!isBrowser) isAppSignedIn[kind] = isSignedIn;
  else if (!isSignedIn) recheckAt = Date.now() + RECHECK_MS;
  return response;
}
