/** The waits of the searches that the user starts, which let their price checks go first. */

import { priceCheckConfig } from "@/web/price-check/price-check-config";
import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import type { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import {
  hasQueue,
  holdForFetch,
  type PauseReason,
  RETRY_MS,
  waitTime,
} from "./stash-requests";

/** The requests that these searches leave free in each of the site's longer windows, for the user's own price checks. */
export const LEFT_FREE = 5;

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

/** Returns the milliseconds until the limiters let a search go out, 0 when they do now. */
export function searchWait(): number {
  const limits = [RATE_LIMIT_RULES.SEARCH, RATE_LIMIT_RULES.FETCH];
  return Math.max(
    ...limits.flatMap((limit) => [
      waitTime(limit),
      ...Array.from(limit, spareWait),
    ]),
  );
}

const priceCheckShown = () => priceCheckConfig().wmWants === "show";

/** Returns why no search may go out now, or null. */
export function searchHold(): PauseReason | null {
  if (priceCheckShown()) return "price-check-open";
  const limits = [RATE_LIMIT_RULES.SEARCH, RATE_LIMIT_RULES.FETCH];
  if (limits.some(hasQueue)) return "busy";
  return limits.every((limit) => waitTime(limit) === 0 && hasSpare(limit))
    ? null
    : "rate-limited";
}

/** Waits until a fetch of such a search may go out, and returns why it stopped waiting, or null. */
export async function holdFetch() {
  return await holdForFetch({
    priceCheckShown,
    deadline: Date.now() + 2 * RETRY_MS,
    stopped: () => false,
    onPause: () => undefined,
  });
}
