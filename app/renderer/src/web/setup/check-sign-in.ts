/** Asks the trade site whether a search is signed in, which only its answer to one shows. */

import { signedInFrom } from "@ipc/browser-link";
import { Host } from "@/web/background/IPC";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import {
  askBrowserAgain,
  isBrowserSite,
  sendTradeRequest,
  tradeLimits,
} from "@/web/price-check/trade/trade-route";
import { readTradeData } from "@/web/price-check/trade/trade-response";

const NEEDS_SIGN_IN = 401;
/** Longer than the 5 seconds between two requests before the site sent its limits, as with a `401`. */
const LONGEST_WAIT_MS = 10_000;
/** A short search, since the site refuses a long one without a sign-in. */
const BODY = JSON.stringify({
  query: {
    status: { option: "securable" },
    stats: [{ type: "and", filters: [] }],
    filters: {
      type_filters: { filters: { category: { option: "jewel" } } },
    },
  },
  sort: { price: "asc" },
});

async function isNextSearchSignedIn(leagueId: string): Promise<boolean> {
  const waitMs = RateLimiter.estimateTime(1, tradeLimits("SEARCH"));
  if (waitMs > LONGEST_WAIT_MS) {
    throw new Error(`Retry after ${Math.ceil(waitMs / 1000)} seconds`);
  }
  const response = await sendTradeRequest(
    "SEARCH",
    `search/${encodeURIComponent(leagueId)}`,
    {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
      },
      body: BODY,
    },
  );
  const isSignedIn = signedInFrom(response.headers.get("x-rate-limit-rules"));
  if (isSignedIn === null && response.status !== NEEDS_SIGN_IN) {
    await readTradeData(response); // Throws what is wrong with the answer
  }
  return isSignedIn === true;
}

/** Returns whether the searches are signed in, after one search without a browser and up to three with one. */
export async function checkSignIn(leagueId: string): Promise<boolean> {
  askBrowserAgain();
  if (await isNextSearchSignedIn(leagueId)) return true;
  // The first shows that its way has no sign-in, so the second goes the other way
  return (
    Host.browserLink.value.isConnected &&
    isBrowserSite() &&
    (await isNextSearchSignedIn(leagueId))
  );
}
