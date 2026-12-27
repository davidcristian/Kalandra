import { Host } from "@/web/background/IPC";
import {
  adjustRateLimits,
  getTradeEndpoint,
  RATE_LIMIT_RULES,
} from "@/web/price-check/trade/common";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import { readTradeData } from "@/web/price-check/trade/trade-response";
import {
  type ListingKind,
  readListing,
  readSearch,
  stashSearchBody,
  type StashListing,
  type StashSearch,
} from "./stash-listings";

// The site sent a longest window of 3 hours on 2026-10-28 and of 6 on 2026-12-22; the budget applies to either
const LONG_WINDOW_SECONDS = 3 * 60 * 60;

/** Returns the searches counted in the SEARCH limiter with the longest window, or undefined before the site sent one of 3 hours or more. */
export function longSearchCount(
  limiters: Iterable<RateLimiter> = RATE_LIMIT_RULES.SEARCH,
): number | undefined {
  let longest: RateLimiter | undefined;
  for (const limiter of limiters) {
    if (!longest || limiter.window > longest.window) longest = limiter;
  }
  return longest && longest.window >= LONG_WINDOW_SECONDS
    ? longest.stack.length
    : undefined;
}

/** Returns true when a request waits in one of the limiters, such as a price check search. */
export function hasQueue(limiters: Iterable<RateLimiter>): boolean {
  return Array.from(limiters).some((limiter) => limiter.queue.value > 0);
}

/** Returns the milliseconds one request would wait for the limiters, 0 when it can go now. */
export function waitTime(limiters: Iterable<RateLimiter>): number {
  return RateLimiter.estimateTime(1, limiters);
}

export const RETRY_MS = 30_000;

/** A reason a background request waits: the price check is open, a request waits in the limiters, or the limiters are full or restricted. */
export type PauseReason = "price-check-open" | "busy" | "rate-limited";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Waits until a background fetch can go without a wait in the FETCH limiters: 30 seconds at a time while the price
 * check is shown or a fetch waits in the limiters, else the limiters' own wait. Returns null when the fetch can go,
 * the reason when the wait would end after `deadline`, and "stopped" when `stopped()` returns true after a wait.
 */
export async function holdForFetch(hold: {
  priceCheckShown: () => boolean;
  deadline: number;
  stopped: () => boolean;
  onPause: (reason: PauseReason) => void;
}): Promise<PauseReason | "stopped" | null> {
  for (;;) {
    const reason: PauseReason | null = hold.priceCheckShown()
      ? "price-check-open"
      : hasQueue(RATE_LIMIT_RULES.FETCH)
        ? "busy"
        : null;
    const wait = reason ? RETRY_MS : waitTime(RATE_LIMIT_RULES.FETCH);
    if (wait === 0) return null;
    if (Date.now() + wait > hold.deadline) return reason ?? "rate-limited";
    if (reason) hold.onPause(reason);
    await sleep(wait);
    if (hold.stopped()) return "stopped";
  }
}

/** Sends the search for the account's listings, those without a price or with one, through the SEARCH limiters. */
export async function sendSearch(
  accountName: string,
  leagueId: string,
  kind: ListingKind = "unpriced",
): Promise<StashSearch> {
  await RateLimiter.waitMulti(RATE_LIMIT_RULES.SEARCH);
  const response = await Host.proxy(
    `${getTradeEndpoint()}/api/trade2/search/${leagueId}`,
    {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(stashSearchBody(accountName, kind)),
    },
  );
  adjustRateLimits(RATE_LIMIT_RULES.SEARCH, response.headers);
  return readSearch(await readTradeData<unknown>(response), response.status);
}

/** Fetches up to 10 listings through the FETCH limiters and returns the readable ones by id. */
export async function sendFetch(
  queryId: string,
  ids: string[],
): Promise<Map<string, StashListing>> {
  await RateLimiter.waitMulti(RATE_LIMIT_RULES.FETCH);
  const response = await Host.proxy(
    `${getTradeEndpoint()}/api/trade2/fetch/${ids.join(",")}?query=${queryId}`,
  );
  adjustRateLimits(RATE_LIMIT_RULES.FETCH, response.headers);
  const data = await readTradeData<{ result?: unknown }>(response);

  const listings = new Map<string, StashListing>();
  const results: unknown[] = Array.isArray(data.result) ? data.result : [];
  for (const result of results) {
    const listing = readListing(result);
    if (listing) listings.set(listing.id, listing);
  }
  const unread = ids.filter((id) => !listings.has(id));
  if (unread.length) {
    console.warn(
      "[stash-prices] The fetch response has no readable listing for:",
      unread.join(", "),
    );
  }
  return listings;
}
