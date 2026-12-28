/** Waits for the trade site's limits, and keeps them while the browser has stopped the extension. */

import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import { searchWait } from "@/web/stash-prices/search-hold";
import { PACE_MS } from "@/web/stash-prices/search-queue";
import { isCount, isRecord, list } from "./json.ts";
import type { TradeKind } from "./trade-site.ts";

const KEY = "limits";
const LIMITS = {
  search: RATE_LIMIT_RULES.SEARCH,
  fetch: RATE_LIMIT_RULES.FETCH,
} as const;
type Kind = keyof typeof LIMITS;

/** Returns the limits that the extension's own requests of a kind wait for, or null when it sends none. */
export function countedLimits(
  kind: TradeKind | null,
): (typeof LIMITS)[Kind] | null {
  if (kind === "SEARCH") return LIMITS.search;
  return kind === "FETCH" ? LIMITS.fetch : null;
}

/** The longest wait. The page says that the trade site blocks searches when one takes longer. */
const LONGEST_WAIT_MS = 10 * 60_000;
/** The shortest wait that the page hears about, since it counts down whole seconds. */
const SHORTEST_WAIT_MS = 1000;

/** What the extension does for one message of the page. */
export interface Job {
  /** Ends the job when the page stops or closes. */
  signal: AbortSignal;
  /** Tells the page that the job goes on at this time. */
  waits: (until: number) => void;
}

/** The trade site allows no request for a long time. */
export class BlockedError extends Error {
  override name = "BlockedError";
  readonly until: number;

  constructor(until: number) {
    super(
      `The trade site blocks requests until ${new Date(until).toISOString()}`,
    );
    this.until = until;
  }
}

let nextSearchAt = 0;

/** Returns when the trade site ends a restriction of these requests, or null without one. */
export function blockedUntil(kind: Kind): number | null {
  const ends = [...LIMITS[kind]].flatMap(
    ({ restriction }) => restriction.value?.releasedAt ?? [],
  );
  return ends.length > 0 ? Math.max(...ends) : null;
}

async function sleep(ms: number, signal: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

async function waitFor(wait: () => number, job: Job) {
  job.signal.throwIfAborted();
  for (let ms = wait(); ms > 0; ms = wait()) {
    const until = Date.now() + ms;
    if (ms > LONGEST_WAIT_MS) throw new BlockedError(until);
    if (ms >= SHORTEST_WAIT_MS) job.waits(until);
    await sleep(ms, job.signal);
  }
}

/** Waits until a search can go out, and leaves as many free for the user's own price checks as the app does. */
export async function searchTurn(job: Job): Promise<void> {
  await waitFor(() => Math.max(searchWait(), nextSearchAt - Date.now()), job);
  nextSearchAt = Date.now() + PACE_MS;
}

/** Waits until a fetch can go out. */
export async function fetchTurn(job: Job): Promise<void> {
  await waitFor(() => RateLimiter.estimateTime(1, LIMITS.fetch), job);
}

/** One limiter as it is stored. */
interface Saved {
  max: number;
  window: number;
  /** When each counted request leaves the window. */
  releases: number[];
  blockedUntil: number | null;
}

function readSaved(value: unknown): Saved | null {
  if (!isRecord(value)) return null;
  const { max, window, blockedUntil } = value;
  if (!isCount(max) || max === 0 || typeof window !== "number") return null;
  return {
    max,
    window,
    releases: list(value.releases).filter(isCount),
    blockedUntil: isCount(blockedUntil) ? blockedUntil : null,
  };
}

/** Stores the limits, because the browser stops the extension after 30 seconds without work. */
export async function saveLimits(): Promise<void> {
  const saved = Object.entries(LIMITS).map(([kind, limiters]) => [
    kind,
    [...limiters].map(
      ({ max, window, stack, restriction }): Saved => ({
        max,
        window,
        releases: stack.map(({ releasedAt }) => releasedAt),
        blockedUntil: restriction.value?.releasedAt ?? null,
      }),
    ),
  ]);
  await chrome.storage.session.set({ [KEY]: Object.fromEntries(saved) });
}

let restored: Promise<void> | null = null;

/** Counts the requests from before the browser stopped the extension, once. */
export async function limitsRestored(): Promise<void> {
  restored ??= restoreLimits().catch((error: unknown) => {
    console.error("Cannot read the trade site's limits:", error);
  });
  await restored;
}

async function restoreLimits(): Promise<void> {
  const { [KEY]: stored } = await chrome.storage.session.get(KEY);
  if (!isRecord(stored)) return;
  for (const [kind, limiters] of Object.entries(LIMITS)) {
    const saved = list(stored[kind]).map(readSaved);
    if (saved.length === 0) continue;
    for (const limiter of [...limiters]) {
      limiters.delete(limiter);
      limiter.destroy();
    }
    for (const each of saved) {
      if (each === null) continue;
      const limiter = new RateLimiter(each.max, each.window);
      limiter.restore(each.releases);
      const left = (each.blockedUntil ?? 0) - Date.now();
      if (left > 0) limiter.restrict(left / 1000);
      limiters.add(limiter);
    }
  }
}
