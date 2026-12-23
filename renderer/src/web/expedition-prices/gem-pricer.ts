import { shallowReactive } from "vue";
import type { ListingPrice } from "@/web/stash-prices/price-item";

/** A gem of the open panel that the price file does not price. */
export interface GemReward {
  /** The name of the game data in English. */
  name: string;
  /** The gem's level, or undefined when the panel names none. */
  level: number | undefined;
}

export type GemPrice =
  | { status: "searching" }
  | { status: "priced"; value: number }
  | { status: "too-few" }
  | { status: "failed" };

/** The least time between the starts of two searches, which leaves the user a search in the site's shortest windows. */
export const PACE_MS = 3000;
/** The wait before a held search is tried again. */
export const HELD_MS = 2000;
/** How long a price is shown again without another search. */
export const FRESH_MS = 60 * 60_000;
/** How long no gem is searched after the trade site failed. */
export const FAILED_MS = 60_000;

export interface GemSources {
  leagueId: () => string | undefined;
  /** Returns why no search may go out now, or null. */
  pause: () => string | null;
  /** Searches one gem; a text says why the search was held on its way. */
  search: (gem: GemReward, league: string) => Promise<ListingPrice | string>;
  /** Writes a line to main's log. */
  log: (message: string) => void;
}

/** Creates the pricer of the panel's gems, which searches those that the user asks for, one after another, and keeps their prices for an hour. */
export function createGemPricer(sources: GemSources) {
  const state = shallowReactive({
    prices: new Map<string, GemPrice>() as ReadonlyMap<string, GemPrice>,
    /** The gems that wait for their search or are searched, the next one first. */
    queue: [] as readonly GemReward[],
    /** Why the next search waits, or null. */
    paused: null as string | null,
  });
  const expires = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let nextSearchAt = 0;
  let lastLogged: string | null = null;

  const keyOf = ({ name, level }: GemReward) =>
    `${sources.leagueId() ?? ""}|${name}|${level ?? ""}`;

  function setPrice(key: string, price: GemPrice | null, keepMs = Infinity) {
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

  const isQueued = (gem: GemReward) =>
    state.queue.some((queued) => keyOf(queued) === keyOf(gem));

  function leaveQueue(gem: GemReward) {
    state.queue = state.queue.filter((queued) => keyOf(queued) !== keyOf(gem));
  }

  function schedule(delayMs: number) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void run(); // run() handles its own failure
    }, delayMs);
  }

  async function run(): Promise<void> {
    if (running) return;
    const gem = state.queue.at(0);
    const league = sources.leagueId();
    if (!gem || !league) return;
    if (Date.now() < nextSearchAt) {
      schedule(nextSearchAt - Date.now());
      return;
    }
    state.paused = sources.pause();
    if (state.paused !== null) {
      schedule(HELD_MS);
      return;
    }
    running = true;
    nextSearchAt = Date.now() + PACE_MS;
    const key = keyOf(gem);
    setPrice(key, { status: "searching" });
    try {
      const result = await sources.search(gem, league);
      if (typeof result === "string") setPrice(key, null);
      else {
        leaveQueue(gem);
        setPrice(
          key,
          result.status === "priced"
            ? { status: "priced", value: result.value }
            : { status: "too-few" },
          FRESH_MS,
        );
      }
      lastLogged = null;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== lastLogged) {
        lastLogged = message;
        sources.log(`Pricing an Expedition gem failed: ${message}`);
      }
      leaveQueue(gem);
      setPrice(key, { status: "failed" });
      nextSearchAt = Date.now() + FAILED_MS;
    } finally {
      running = false;
    }
    void run(); // run() handles its own failure
  }

  return {
    state,
    /** Searches a gem after those that wait, unless it waits too or has a price that is not an hour old. */
    ask(gem: GemReward) {
      const key = keyOf(gem);
      if (isQueued(gem) || isPriced(key)) return;
      setPrice(key, null);
      state.queue = [...state.queue, gem];
      void run(); // run() handles its own failure
    },
    /** Drops the gems that wait for their search. */
    dropQueue() {
      clearTimeout(timer);
      state.queue = [];
    },
    isQueued,
    /** Returns the result of a gem's last search, or undefined without one. */
    priceOf(gem: GemReward): GemPrice | undefined {
      const key = keyOf(gem);
      const price = state.prices.get(key);
      return price?.status === "searching" || isFresh(key) ? price : undefined;
    },
  };
}
