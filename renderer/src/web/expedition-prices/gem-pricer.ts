import { shallowReactive } from "vue";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import type { PricerStatus } from "@/web/stash-prices/pricer-state";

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
  pause: () => PricerStatus | null;
  /** Searches one gem; a text says why the search was held on its way. */
  search: (gem: GemReward, league: string) => Promise<ListingPrice | string>;
  /** Writes a line to main's log. */
  log: (message: string) => void;
}

/** Creates the pricer of the panel's gems, which searches them one after another and keeps their prices for an hour. */
export function createGemPricer(sources: GemSources) {
  const state = shallowReactive({
    prices: new Map<string, GemPrice>() as ReadonlyMap<string, GemPrice>,
    /** Whether the user's search budget holds the searches. */
    budgetReached: false,
  });
  const expires = new Map<string, number>();
  let wanted: readonly GemReward[] = [];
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

  const isDue = (gem: GemReward) => {
    const key = keyOf(gem);
    return !state.prices.has(key) || Date.now() >= (expires.get(key) ?? 0);
  };

  function schedule(delayMs: number) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void run(); // run() handles its own failure
    }, delayMs);
  }

  async function run(): Promise<void> {
    if (running) return;
    const gem = wanted.find(isDue);
    const league = sources.leagueId();
    if (!gem || !league) return;
    if (Date.now() < nextSearchAt) {
      schedule(nextSearchAt - Date.now());
      return;
    }
    const reason = sources.pause();
    state.budgetReached = reason === "budget-reached";
    if (reason) {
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
      else if (result.status === "priced") {
        setPrice(key, { status: "priced", value: result.value }, FRESH_MS);
      } else setPrice(key, { status: "too-few" }, FRESH_MS);
      lastLogged = null;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== lastLogged) {
        lastLogged = message;
        sources.log(`Pricing an Expedition gem failed: ${message}`);
      }
      setPrice(key, { status: "failed" }, FAILED_MS);
      nextSearchAt = Date.now() + FAILED_MS;
    } finally {
      running = false;
    }
    void run(); // run() handles its own failure
  }

  return {
    state,
    /** Searches these gems, the first one first, and none that an earlier call asked for and this one does not. */
    want(gems: readonly GemReward[]) {
      wanted = gems;
      clearTimeout(timer);
      void run(); // run() handles its own failure
    },
    /** Returns the price of a gem, or undefined while it waits for its search. */
    priceOf: (gem: GemReward): GemPrice | undefined =>
      state.prices.get(keyOf(gem)),
  };
}
