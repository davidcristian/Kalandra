/** The waits of the searches that the user starts with a click, which let their price checks go first. */

import { priceCheckConfig } from "@/web/price-check/price-check-config";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import {
  tradeLimits,
  type TradeSender,
} from "@/web/price-check/trade/trade-route";

/** Why a search waits: the price check is open, a request waits in the limiters, or the limiters are full or restricted. */
export type PauseReason = "price-check-open" | "busy" | "rate-limited";

/** The requests that these searches leave free in each of the site's longer windows, for the user's own price checks. */
export const LEFT_FREE = 5;

/** The wait before a held fetch is tried again. */
export const RETRY_MS = 30_000;

/** The wait before a held search is tried again. */
export const HELD_MS = 2000;

/** Returns whether a request waits in one of the limiters, such as a price check search. */
export function hasQueue(limiters: Iterable<RateLimiter>): boolean {
  return Array.from(limiters).some((limiter) => limiter.queue.value > 0);
}

/** Returns the milliseconds one request would wait for the limiters, 0 when it can go now. */
export function waitTime(limiters: Iterable<RateLimiter>): number {
  return RateLimiter.estimateTime(1, limiters);
}

/** Returns whether the limiters have more requests free than these searches leave to the user. */
function hasSpare(limiters: Iterable<RateLimiter>): boolean {
  return Array.from(limiters).every(
    ({ max, available }) => max <= 2 * LEFT_FREE || available > LEFT_FREE,
  );
}

/** Returns the milliseconds until `hasSpare()` is true for a limiter, 0 when it is now. */
function spareWait({ max, stack }: RateLimiter): number {
  const tooMany = stack.length - (max - LEFT_FREE) + 1;
  if (max <= 2 * LEFT_FREE || tooMany <= 0) return 0;
  const released = stack
    .map(({ releasedAt }) => releasedAt)
    .sort((a, b) => a - b);
  return Math.max(0, released[tooMany - 1] - Date.now());
}

/** Returns the milliseconds until a request can go out and leave enough free for the user, 0 when one can now. */
export function turnWait(limiters: Set<RateLimiter>): number {
  return Math.max(waitTime(limiters), ...Array.from(limiters, spareWait));
}

const searchLimits = (sender?: TradeSender) => [
  tradeLimits("SEARCH", sender),
  tradeLimits("FETCH", sender),
];

/** Returns the milliseconds until the limiters let a search go out, 0 when they do now. */
export function searchWait(sender?: TradeSender): number {
  return Math.max(...searchLimits(sender).map(turnWait));
}

const priceCheckShown = () => priceCheckConfig().wmWants === "show";

/** Returns why no search may go out now, or null. */
export function searchHold(sender?: TradeSender): PauseReason | null {
  if (priceCheckShown()) return "price-check-open";
  const limits = searchLimits(sender);
  if (limits.some(hasQueue)) return "busy";
  return limits.every((limit) => waitTime(limit) === 0 && hasSpare(limit))
    ? null
    : "rate-limited";
}

/** Returns why no fetch may go out now, or null. */
function fetchHold(limits: Set<RateLimiter>): PauseReason | null {
  if (priceCheckShown()) return "price-check-open";
  if (hasQueue(limits)) return "busy";
  return waitTime(limits) > 0 ? "rate-limited" : null;
}

/**
 * Waits at most a minute until a fetch of such a search can go without a wait in its limiters. Returns null when it
 * can, or the reason when the wait would take longer.
 */
export async function holdFetch(
  sender?: TradeSender,
): Promise<PauseReason | null> {
  const deadline = Date.now() + 2 * RETRY_MS;
  for (;;) {
    const limits = tradeLimits("FETCH", sender);
    const reason = fetchHold(limits);
    if (reason === null) return null;
    const wait = reason === "rate-limited" ? waitTime(limits) : RETRY_MS;
    if (Date.now() + wait > deadline) return reason;
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}
