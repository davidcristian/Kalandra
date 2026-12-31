/**
 * Sends each trade request with one of two sign-ins, the app's own or the browser's, and keeps the limits of each. The
 * trade site allows a signed-in account more searches, and blocks an address for up to an hour that sends too many.
 */

import { shallowReactive } from "vue";
import { isLinkedSite, NO_LINK, signedInFrom } from "@ipc/browser-link";
import {
  NOT_SENT_HEADER,
  type NotSentReason,
  type RequestSender,
} from "@ipc/request-sender";
import { Host } from "@/web/background/IPC";
import {
  adjustRateLimits,
  preventQueueCreation,
  RATE_LIMIT_RULES,
  startLimits,
} from "./common";
import { RateLimiter } from "./RateLimiter";
import { tradeApi } from "./search-site";
import { isSignInRefusal, NotSentError } from "./trade-response";

type TradeRequestKind = keyof typeof RATE_LIMIT_RULES;
/** What asks for a request: `appraiser` for a search that no click started, which has a name of its own on both ways. */
export type TradeSender = "main" | "appraiser";
const THROUGH_BROWSER = {
  main: "browser",
  appraiser: "browser-appraiser",
} as const satisfies Record<TradeSender, RequestSender>;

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

/** Returns whether the trade site of the user's language shares the sign-in that the browser extension uses. */
export function isBrowserSite(): boolean {
  return isLinkedSite(tradeApi().host);
}

/**
 * Returns whether the next request goes through the browser. The app's own first request shows whether its sign-in
 * works, and brings the limits that the searches of the browser count against too.
 */
function usesBrowser(kind: TradeRequestKind): boolean {
  const { isConnected, isSignedIn } = Host.browserLink.value;
  if (!isConnected || isAppSignedIn[kind] !== false) return false;
  if (!isBrowserSite()) return false;
  return isSignedIn !== false || Date.now() >= recheckAt;
}

/** Returns the limits that the next request of a kind waits for. */
export function tradeLimits(kind: TradeRequestKind): Set<RateLimiter> {
  return usesBrowser(kind) ? BROWSER_LIMITS[kind] : RATE_LIMIT_RULES[kind];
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

/** Lets the next request go through the browser at once, for a user who has just signed in there. */
export function askBrowserAgain(): void {
  recheckAt = 0;
}

/** Sends a request when the limits of its way allow it. Throws a NotSentError when main did not send it. */
async function sendAs(
  sender: TradeSender,
  isBrowser: boolean,
  kind: TradeRequestKind,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const limits = isBrowser ? BROWSER_LIMITS[kind] : RATE_LIMIT_RULES[kind];
  const api = tradeApi();
  await RateLimiter.waitMulti(limits);
  const counted = [...limits];
  const response = await Host.proxy(
    `${api.host}${api.path}/${path}`,
    init,
    isBrowser ? THROUGH_BROWSER[sender] : sender,
  );
  const notSent = response.headers.get(NOT_SENT_HEADER) as NotSentReason | null;
  if (notSent !== null) {
    for (const limiter of counted) limiter.removeHit();
    throw new NotSentError(notSent, response.status);
  }
  countAlso(isBrowser ? RATE_LIMIT_RULES[kind] : BROWSER_LIMITS[kind]);
  adjustRateLimits(limits, response.headers);
  if (response.status === NEEDS_SIGN_IN) {
    noteRefusal(kind, isBrowser);
    return response;
  }
  const isSignedIn = signedInFrom(response.headers.get("x-rate-limit-rules"));
  if (isSignedIn === null) return response;
  knownLimits.add(limits);
  if (!isBrowser) isAppSignedIn[kind] = isSignedIn;
  else if (!isSignedIn) recheckAt = Date.now() + RECHECK_MS;
  else if (Host.browserLink.value.isSignedIn === false) {
    // A 401 changes nothing in main, so main sends no change after the next sign-in either
    Host.browserLink.value = { ...Host.browserLink.value, isSignedIn: true };
  }
  return response;
}

/** Sends a request through the browser. Returns null when the trade site did not get it and the app can send it itself. */
async function sendThroughBrowser(
  sender: TradeSender,
  kind: TradeRequestKind,
  path: string,
  init?: RequestInit,
): Promise<Response | null> {
  try {
    return await sendAs(sender, true, kind, path, init);
  } catch (error) {
    if (!(error instanceof NotSentError)) throw error;
    if (error.reason === "refused") throw error;
    // The browser closed, and main's message about it is still on its way
    if (error.reason === "no-browser") Host.browserLink.value = NO_LINK;
    return null;
  }
}

/** Returns whether the site refused the app's own request without a sign-in, and the browser can send it with one. */
async function canBrowserRepeat(
  kind: TradeRequestKind,
  response: Response,
): Promise<boolean> {
  const isSignedIn = isAppSignedIn[kind];
  if (isSignedIn === true) return false;
  if (isSignedIn === false && !usesBrowser(kind)) return false;
  if (!(await isSignInRefusal(response))) return false;
  // A refusal without the limits is all that shows the missing sign-in, also to a browser that connects later
  isAppSignedIn[kind] = false;
  return usesBrowser(kind);
}

/**
 * Sends a request to `<path>` of the trade site's API when its limits allow it, and returns the site's answer. Throws a
 * NotSentError when main forwards no such request. The site gets it once, or again after it refused it without a sign-in.
 */
export async function sendTradeRequest(
  kind: TradeRequestKind,
  path: string,
  init?: RequestInit,
  sender: TradeSender = "main",
): Promise<Response> {
  if (usesBrowser(kind)) {
    const answer = await sendThroughBrowser(sender, kind, path, init);
    if (answer) return answer;
    preventQueueCreation([{ count: 1, limiters: RATE_LIMIT_RULES[kind] }]);
    return await sendAs(sender, false, kind, path, init);
  }
  const response = await sendAs(sender, false, kind, path, init);
  if (!(await canBrowserRepeat(kind, response))) return response;
  // The site did not search, so the browser can still send the request
  return (await sendThroughBrowser(sender, kind, path, init)) ?? response;
}
