import { shallowReactive } from "vue";
import { logToMain } from "@/web/background/log-to-main";
import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import type { StashListing } from "./stash-listings";
import {
  hasQueue,
  holdForFetch,
  type PauseReason,
  RETRY_MS,
  sendFetch,
  sendSearch,
  longSearchCount,
  waitTime,
} from "./stash-requests";
import {
  clampBudget,
  clampInterval,
  type ReaderSettings,
} from "./reader-settings";

// The trade site returns at most 10 listings per fetch request
const FETCH_SIZE = 10;

/** The least time between two checks after the user changed the tab: the site lists an item about a minute later. */
export const QUICK_MS = 60_000;

/** The most quick checks after one change, since each check also sends up to 10 fetches. */
export const QUICK_CHECKS = 3;

/** What the reader reads from the app, each time it needs the value. */
export interface ReaderSources {
  settings: () => ReaderSettings;
  accountName: () => string;
  leagueId: () => string | undefined;
  priceCheckShown: () => boolean;
}

export type ReaderStatus =
  | "off"
  | "no-account"
  | "no-league"
  | "budget-reached"
  | PauseReason
  | "checking"
  | "waiting"
  | "error";

export interface ReaderState {
  status: ReaderStatus;
  error: string | null;
  /** The listings in the tab, newest first. */
  listings: StashListing[];
  /** The names of the tabs that hold the listings that were read, `listings` and the others. */
  tabs: string[];
  /** The count of the account's listings without a price that the last search reported. */
  total: number | null;
  /** The ids the last search returned, at most 100. */
  read: number;
  lastCheckAt: number | null;
  nextCheckAt: number | null;
}

const NO_LISTINGS = { listings: [], tabs: [], total: null, read: 0 };

type RunEnd = "done" | "stopped" | PauseReason;

/** Creates the reader that searches the account's listings without a price when the user enters a hideout or asks for it, and keeps those in the tab. */
export function createStashReader(sources: ReaderSources) {
  const state = shallowReactive<ReaderState>({
    status: "off",
    error: null,
    ...NO_LISTINGS,
    lastCheckAt: null,
    nextCheckAt: null,
  });
  // Each fetched id, with its listing, or null when the fetch had no readable listing for it
  const fetched = new Map<string, StashListing | null>();
  let fetchedFor: string | null = null;
  let order: string[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let runId = 0;
  let running = false;
  let loggedError: string | null = null;
  let quickChecks = 0;

  const intervalMs = (settings: ReaderSettings) =>
    clampInterval(settings.intervalMinutes) * 60_000;

  const keyOf = (settings: ReaderSettings) =>
    JSON.stringify([
      sources.leagueId() ?? "",
      sources.accountName().trim(),
      settings.tabName,
    ]);

  function schedule(delayMs: number) {
    clearTimeout(timer);
    state.nextCheckAt = Date.now() + delayMs;
    timer = setTimeout(() => {
      void check();
    }, delayMs);
  }

  function reasonToWait(settings: ReaderSettings): ReaderStatus | null {
    if (!sources.accountName().trim()) return "no-account";
    if (!sources.leagueId()) return "no-league";
    if (sources.priceCheckShown()) return "price-check-open";
    if (hasQueue(RATE_LIMIT_RULES.SEARCH)) return "busy";
    const searches = longSearchCount() ?? 0;
    if (searches >= clampBudget(settings.searchBudget)) return "budget-reached";
    if (waitTime(RATE_LIMIT_RULES.SEARCH) > 0) return "rate-limited";
    return null;
  }

  function publish(tabName: string) {
    const readable = order.flatMap((id) => fetched.get(id) ?? []);
    state.listings = readable.filter(({ stashName }) => stashName === tabName);
    state.tabs = [...new Set(readable.map(({ stashName }) => stashName))];
  }

  function places(): string {
    return JSON.stringify(state.listings.map(({ id, x, y }) => [id, x, y]));
  }

  async function read(
    id: number,
    settings: ReaderSettings,
    deadline: number,
  ): Promise<RunEnd> {
    const key = keyOf(settings);
    if (key !== fetchedFor) {
      fetched.clear();
      order = [];
      fetchedFor = key;
    }
    const search = await sendSearch(
      sources.accountName().trim(),
      sources.leagueId() ?? "",
    );
    if (id !== runId) return "stopped";

    const listed = new Set(search.ids);
    for (const fetchedId of [...fetched.keys()]) {
      if (!listed.has(fetchedId)) fetched.delete(fetchedId);
    }
    order = search.ids;
    state.total = search.total;
    state.read = search.ids.length;
    publish(settings.tabName);

    // The search gives no sign that an item moved, so each check reads every listing's place again
    for (let start = 0; start < search.ids.length; start += FETCH_SIZE) {
      const end = await holdForFetch({
        priceCheckShown: sources.priceCheckShown,
        deadline,
        stopped: () => id !== runId,
        onPause: (reason) => {
          state.status = reason;
        },
      });
      if (end) return end;
      state.status = "checking";
      const chunk = search.ids.slice(start, start + FETCH_SIZE);
      const listings = await sendFetch(search.queryId, chunk);
      if (id !== runId) return "stopped";
      for (const listingId of chunk) {
        fetched.set(listingId, listings.get(listingId) ?? null);
      }
      publish(settings.tabName);
    }
    return "done";
  }

  function fail(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    state.status = "error";
    state.error = message;
    state.lastCheckAt = Date.now();
    console.warn("[stash-prices] The stash tab check failed:", error);
    if (message !== loggedError) {
      loggedError = message;
      logToMain(
        "warn",
        `[stash-prices] The stash tab check failed: ${message}`,
      );
    }
  }

  async function check(): Promise<void> {
    if (running) return;
    clearTimeout(timer);
    state.nextCheckAt = null;
    const settings = sources.settings();
    if (!settings.enabled) {
      stop();
      return;
    }
    const reason = reasonToWait(settings);
    if (reason) {
      state.status = reason;
      // The searches of the budget come back over hours, so the next hideout tries again
      if (reason !== "budget-reached") schedule(RETRY_MS);
      return;
    }

    const id = ++runId;
    running = true;
    state.status = "checking";
    state.error = null;
    const before = places();
    quickChecks = Math.max(0, quickChecks - 1);
    try {
      const end = await read(id, settings, Date.now() + intervalMs(settings));
      if (end === "stopped") return;
      if (end === "done") {
        state.status = "waiting";
        state.lastCheckAt = Date.now();
        loggedError = null;
        if (places() !== before) quickChecks = 0;
        if (quickChecks > 0) schedule(QUICK_MS);
      } else {
        state.status = end;
        schedule(RETRY_MS);
      }
    } catch (error) {
      if (id !== runId) return;
      fail(error);
    } finally {
      if (id === runId) running = false;
    }
  }

  function forget() {
    fetched.clear();
    fetchedFor = null;
    order = [];
    Object.assign(state, NO_LISTINGS);
  }

  /** Stops the timer and the running check, and forgets every listing. */
  function stop() {
    runId++;
    running = false;
    quickChecks = 0;
    clearTimeout(timer);
    forget();
    Object.assign(state, {
      status: "off",
      error: null,
      lastCheckAt: null,
      nextCheckAt: null,
    });
  }

  /** Applies changed settings: stops when off, forgets the listings and checks at once for another tab, account or league. */
  function refresh() {
    const settings = sources.settings();
    if (!settings.enabled) {
      stop();
      return;
    }
    const changed = fetchedFor !== null && keyOf(settings) !== fetchedFor;
    if (running && !changed) return;
    if (running) {
      runId++;
      running = false;
    }
    if (changed) forget();
    if (state.lastCheckAt === null || changed) schedule(0);
  }

  /** Returns whether the last check is older than the interval, which is also the wait after an error. */
  const isDue = () =>
    Date.now() >= (state.lastCheckAt ?? 0) + intervalMs(sources.settings());

  /** Checks when the user enters a hideout, at most once per interval. */
  function enterHideout() {
    if (!sources.settings().enabled || running || !isDue()) return;
    schedule(0);
  }

  /** Checks after the user opened the tab, until a check finds a change, at most `checks` times and a minute apart. */
  function tabOpened(checks = QUICK_CHECKS) {
    if (state.status === "error" && !isDue()) return;
    quickChecks = checks;
    if (running) return;
    const last = state.lastCheckAt ?? Number.NEGATIVE_INFINITY;
    const due = Math.max(Date.now(), last + QUICK_MS);
    schedule(Math.min(due, state.nextCheckAt ?? due) - Date.now());
  }

  /** Checks at once, unless a check runs; the budget and the pauses still apply. */
  function checkNow(): Promise<void> {
    return check();
  }

  return { state, refresh, enterHideout, tabOpened, checkNow, stop };
}

export type StashReader = ReturnType<typeof createStashReader>;
