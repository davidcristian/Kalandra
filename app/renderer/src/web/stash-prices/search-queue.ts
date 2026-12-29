/** Prices items with one trade search each, for the Expedition gems and the items the user clicks in the stash. */

import { shallowReactive } from "vue";
import type { ListingPrice } from "./price-item";
import { HELD_MS, type PauseReason } from "./search-hold";

/** The price of an item in the queue. */
export type SearchedPrice =
  | { status: "searching" }
  | Extract<ListingPrice, { status: "priced" | "too-few" | "failed" }>;

/** The least time between the starts of two searches, which leaves the user a search in the site's shortest windows. */
export const PACE_MS = 3000;
export { HELD_MS };
/** How long a price is shown again without another search. */
export const FRESH_MS = 60 * 60_000;
/** How long no item is searched after the trade site failed. */
export const FAILED_MS = 60_000;

/** What the queue reads from the app, each time it needs the value. */
export interface SearchSources<T, Reason extends string = PauseReason> {
  /** Returns what tells two items apart: equal keys share one price. */
  keyOf: (item: T) => string;
  /** What the log calls an item. */
  label: string;
  leagueId: () => string | undefined;
  /** Returns why no search may go out now, or null. */
  pause: () => Reason | null;
  /** Returns the milliseconds until the trade site's limits let a search go out. */
  waitMs?: () => number;
  /** Searches one item, `isAgain` without an answer from before; a text says why the search was held on its way. */
  search: (
    item: T,
    league: string,
    isAgain: boolean,
  ) => Promise<ListingPrice | PauseReason>;
  /** Called with the error of a search that failed. */
  onError?: (error: unknown) => void;
  /** Writes a line to main's log. */
  log: (message: string) => void;
}

/** Creates a queue that searches the items asked for, one after another, and keeps their prices for an hour. */
export function createSearchQueue<T, Reason extends string = PauseReason>(
  sources: SearchSources<T, Reason>,
) {
  const state = shallowReactive({
    prices: new Map<string, SearchedPrice>() as ReadonlyMap<
      string,
      SearchedPrice
    >,
    /** The items that wait for their search or are searched, the next one first. */
    queue: [] as readonly T[],
    /** Why the next search waits, or null. */
    paused: null as Reason | null,
    /** When the next search goes out, or null while that is not known or one runs. */
    nextSearchAt: null as number | null,
  });
  const expires = new Map<string, number>();
  const renewed = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let nextSearchAt = 0;
  let lastLogged: string | null = null;

  const keyOf = (item: T) =>
    `${sources.leagueId() ?? ""}|${sources.keyOf(item)}`;

  function setPrice(
    key: string,
    price: SearchedPrice | null,
    keepMs = Infinity,
  ) {
    const prices = new Map(state.prices);
    if (price) prices.set(key, price);
    else prices.delete(key);
    expires.set(key, Date.now() + keepMs);
    state.prices = prices;
  }

  const isFresh = (key: string) => Date.now() < (expires.get(key) ?? 0);

  const isPriced = (key: string) => {
    const price = state.prices.get(key);
    return price !== undefined && price.status !== "failed" && isFresh(key);
  };

  const isQueued = (item: T) =>
    state.queue.some((queued) => keyOf(queued) === keyOf(item));

  function leaveQueue(item: T) {
    state.queue = state.queue.filter((queued) => keyOf(queued) !== keyOf(item));
  }

  function schedule(delayMs: number) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void run(); // run() handles its own failure
    }, delayMs);
  }

  async function run(): Promise<void> {
    if (running) return;
    const item = state.queue.at(0);
    const league = sources.leagueId();
    if (!item || !league) return;
    const waitMs = sources.waitMs?.() ?? 0;
    if (Date.now() < nextSearchAt) {
      state.nextSearchAt = Math.max(nextSearchAt, Date.now() + waitMs);
      schedule(nextSearchAt - Date.now());
      return;
    }
    state.paused = sources.pause();
    if (state.paused !== null) {
      const isLimited = state.paused === "rate-limited" && waitMs > 0;
      state.nextSearchAt = isLimited ? Date.now() + waitMs : null;
      schedule(isLimited ? Math.min(waitMs, HELD_MS) : HELD_MS);
      return;
    }
    running = true;
    state.nextSearchAt = null;
    nextSearchAt = Date.now() + PACE_MS;
    const key = keyOf(item);
    setPrice(key, { status: "searching" });
    try {
      const result = await sources.search(item, league, renewed.has(key));
      if (typeof result === "string") setPrice(key, null);
      else {
        renewed.delete(key);
        leaveQueue(item);
        setPrice(
          key,
          result.status === "priced" ? result : { status: "too-few" },
          FRESH_MS,
        );
      }
      lastLogged = null;
    } catch (error) {
      sources.onError?.(error);
      const message = error instanceof Error ? error.message : String(error);
      if (message !== lastLogged) {
        lastLogged = message;
        sources.log(`Pricing ${sources.label} failed: ${message}`);
      }
      leaveQueue(item);
      setPrice(key, { status: "failed", message });
      nextSearchAt = Date.now() + FAILED_MS;
    } finally {
      running = false;
    }
    void run(); // run() handles its own failure
  }

  function ask(item: T) {
    const key = keyOf(item);
    if (isQueued(item) || isPriced(key)) return;
    setPrice(key, null);
    state.queue = [...state.queue, item];
    void run(); // run() handles its own failure
  }

  return {
    state,
    /** Searches an item after those that wait, unless it waits too or has a price that is not an hour old. */
    ask,
    /** Searches an item that has a price again, with a new answer of the trade site. */
    askAgain(item: T) {
      if (isQueued(item)) return;
      setPrice(keyOf(item), null);
      renewed.add(keyOf(item));
      ask(item);
    },
    /** Shows a price that is known already for an item, which then needs no search. */
    settle(item: T, price: ListingPrice) {
      if (price.status !== "priced" && price.status !== "too-few") return;
      setPrice(keyOf(item), price, FRESH_MS);
    },
    /** Drops the items that wait for their search. */
    dropQueue() {
      clearTimeout(timer);
      state.queue = [];
    },
    isQueued,
    /** Returns whether an item is the first that waits, or the one that is searched. */
    isNext(item: T): boolean {
      const next = state.queue.at(0);
      return next !== undefined && keyOf(next) === keyOf(item);
    },
    /** Returns the result of an item's last search, or undefined without one. */
    priceOf(item: T): SearchedPrice | undefined {
      const key = keyOf(item);
      const price = state.prices.get(key);
      return price?.status === "searching" || isFresh(key) ? price : undefined;
    },
  };
}
