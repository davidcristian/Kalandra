import type { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import {
  hasQueue,
  type PauseReason,
  RETRY_MS,
  waitTime,
} from "@/web/stash-prices/search-hold";
import { readTradeData } from "@/web/price-check/trade/trade-response";
import {
  sendTradeRequest,
  tradeLimits,
} from "@/web/price-check/trade/trade-route";
import {
  type AccountSearch,
  readListing,
  readSearch,
  stashSearchBody,
  type StashListing,
  type StashSearch,
} from "./stash-listings";

export { hasQueue, type PauseReason, RETRY_MS, waitTime };

// The site sent a longest window of 3 hours on 2026-10-28 and of 6 on 2026-12-22; the budget applies to either
const LONG_WINDOW_SECONDS = 3 * 60 * 60;

/** Returns the searches counted in the SEARCH limiter with the longest window, or undefined before the site sent one of 3 hours or more. */
export function longSearchCount(
  limiters: Iterable<RateLimiter> = tradeLimits("SEARCH"),
): number | undefined {
  let longest: RateLimiter | undefined;
  for (const limiter of limiters) {
    if (!longest || limiter.window > longest.window) longest = limiter;
  }
  return longest && longest.window >= LONG_WINDOW_SECONDS
    ? longest.stack.length
    : undefined;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface RequestHold {
  priceCheckShown: () => boolean;
  deadline: number;
  stopped: () => boolean;
  onPause: (reason: PauseReason) => void;
}

/**
 * Waits until a background request can go without a wait in its limiters: 30 seconds at a time while the price check is
 * shown or a request waits in the limiters, else the limiters' own wait. Returns null when the request can go, the
 * reason when the wait would end after `deadline`, and "stopped" when `stopped()` returns true after a wait.
 */
export async function holdRequest(
  kind: "SEARCH" | "FETCH",
  hold: RequestHold,
): Promise<PauseReason | "stopped" | null> {
  for (;;) {
    // The browser can connect or close during a wait
    const limiters = tradeLimits(kind);
    const reason: PauseReason | null = hold.priceCheckShown()
      ? "price-check-open"
      : hasQueue(limiters)
        ? "busy"
        : null;
    const wait = reason ? RETRY_MS : waitTime(limiters);
    if (wait === 0) return null;
    if (Date.now() + wait > hold.deadline) return reason ?? "rate-limited";
    if (reason) hold.onPause(reason);
    await sleep(wait);
    if (hold.stopped()) return "stopped";
  }
}

/** Waits until a background fetch can go, as `holdRequest()` does. */
export async function holdForFetch(hold: RequestHold) {
  return await holdRequest("FETCH", hold);
}

/** Sends a search of the account's listings through the SEARCH limiters. */
export async function sendSearch(
  accountName: string,
  leagueId: string,
  options?: AccountSearch,
): Promise<StashSearch> {
  const response = await sendTradeRequest(
    "SEARCH",
    `search/${encodeURIComponent(leagueId)}`,
    {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(stashSearchBody(accountName, options)),
    },
    "appraiser",
  );
  return readSearch(await readTradeData<unknown>(response), response.status);
}

/** Fetches up to 10 listings through the FETCH limiters and returns the readable ones by id. */
export async function sendFetch(
  queryId: string,
  ids: string[],
): Promise<Map<string, StashListing>> {
  const response = await sendTradeRequest(
    "FETCH",
    `fetch/${ids.join(",")}?query=${queryId}`,
    undefined,
    "appraiser",
  );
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
      "[appraiser] The fetch response has no readable listing for:",
      unread.join(", "),
    );
  }
  return listings;
}
