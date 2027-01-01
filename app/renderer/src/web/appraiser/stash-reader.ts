import { shallowReactive } from "vue";
import { createErrorPause } from "./error-pause";
import { noteQueueError } from "./queue-block";
import { Host } from "@/web/background/IPC";
import { logToMain } from "@/web/background/log-to-main";
import { needsSignIn } from "@/web/price-check/trade/trade-response";
import { tradeLimits } from "@/web/price-check/trade/trade-route";
import { readAccount } from "./account-read";
import { createListingStore } from "./listing-store";
import {
  NO_LISTINGS,
  type ReaderState,
  type ReaderStatus,
} from "./reader-state";
import {
  hasQueue,
  RETRY_MS,
  longSearchCount,
  waitTime,
} from "./stash-requests";
import {
  clampBudget,
  clampInterval,
  itemLimit,
  type ReaderSettings,
} from "./reader-settings";

/** The most listings of the tab, older than the last search returns, that a check reads again, and that a quick one does. */
const RECHECK = 200;
const QUICK_RECHECK = 50;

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

export type { ReaderState, ReaderStatus };

/** Creates the reader that searches the account's listings without a price when the user enters a hideout or asks for it, and keeps those in the tab. */
export function createStashReader(sources: ReaderSources) {
  const state = shallowReactive<ReaderState>({
    status: "off",
    error: null,
    ...NO_LISTINGS,
    lastCheckAt: null,
    nextCheckAt: null,
  });
  const store = createListingStore();
  const pause = createErrorPause();
  let fetchedFor: string | null = null;
  let readsAll = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let runId = 0;
  let running = false;
  let loggedError: string | null = null;
  let quickChecks = 0;
  /** Whether the last check failed without a sign-in and without a browser that can have one. */
  let waitsForBrowser = false;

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
    if (hasQueue(tradeLimits("SEARCH"))) return "busy";
    const searches = longSearchCount() ?? 0;
    if (searches >= clampBudget(settings.searchBudget)) return "budget-reached";
    if (waitTime(tradeLimits("SEARCH")) > 0) return "rate-limited";
    return null;
  }

  function publish(settings: ReaderSettings) {
    const readable = store.listings();
    state.read = Math.min(store.count(), state.total ?? 0);
    const inTab = store.inTab(settings.tabName);
    const limit = itemLimit(settings);
    state.listings = inTab.slice(0, limit);
    state.isCut = inTab.length > limit;
    state.hasMore =
      (state.total ?? 0) > store.inSearch() && inTab.length < limit;
    state.tabs = [...new Set(readable.map(({ stashName }) => stashName))];
  }

  function places(): string {
    return JSON.stringify(state.listings.map(({ id, x, y }) => [id, x, y]));
  }

  async function read(id: number, settings: ReaderSettings, isQuick: boolean) {
    const key = keyOf(settings);
    if (key !== fetchedFor) {
      store.clear();
      fetchedFor = key;
    }
    return await readAccount({
      store,
      settings,
      accountName: sources.accountName().trim(),
      leagueId: sources.leagueId() ?? "",
      recheck: isQuick ? QUICK_RECHECK : RECHECK,
      readAll: readsAll,
      maxHoldMs: intervalMs(settings),
      priceCheckShown: sources.priceCheckShown,
      stopped: () => id !== runId,
      onSearch: ({ total }) => {
        state.total = total;
        publish(settings);
      },
      onProgress: (pause) => {
        state.status = pause ?? "checking";
        if (!pause) publish(settings);
      },
    });
  }

  function fail(error: unknown, settings: ReaderSettings) {
    noteQueueError(error);
    pause.start(error, settings);
    const message = error instanceof Error ? error.message : String(error);
    state.status = "error";
    state.error = message;
    state.lastCheckAt = Date.now();
    waitsForBrowser = needsSignIn(error) && !Host.browserLink.value.isConnected;
    console.warn("[appraiser] The stash tab check failed:", error);
    if (message !== loggedError) {
      loggedError = message;
      logToMain("warn", `[appraiser] The stash tab check failed: ${message}`);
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
    waitsForBrowser = false;
    state.status = "checking";
    state.error = null;
    const before = places();
    const isQuick = quickChecks > 0;
    quickChecks = Math.max(0, quickChecks - 1);
    try {
      const end = await read(id, settings, isQuick);
      if (end === "stopped") return;
      if (!end) {
        state.status = "waiting";
        state.lastCheckAt = Date.now();
        loggedError = null;
        pause.clear();
        if (places() !== before) quickChecks = 0;
        if (quickChecks > 0) schedule(QUICK_MS);
      } else {
        state.status = end;
        if (end !== "budget-reached") schedule(RETRY_MS);
      }
    } catch (error) {
      if (id !== runId) return;
      fail(error, settings);
    } finally {
      if (id === runId) running = readsAll = false;
    }
  }

  function forget() {
    store.clear();
    fetchedFor = null;
    readsAll = false;
    Object.assign(state, NO_LISTINGS);
  }

  /** Stops the timer and the running check, and forgets every listing. */
  function stop() {
    runId++;
    running = false;
    waitsForBrowser = false;
    quickChecks = 0;
    clearTimeout(timer);
    forget();
    pause.clear();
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
    else if (fetchedFor !== null) publish(settings);
    if (state.lastCheckAt === null || changed) schedule(0);
  }

  /** Returns whether the last check is older than the interval, or than the wait after an error. */
  const isDue = () =>
    state.status === "error"
      ? pause.left() === 0
      : Date.now() >= (state.lastCheckAt ?? 0) + intervalMs(sources.settings());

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

  /** Checks again when a browser connected after a check that needs its sign-in, as at each start with the extension. */
  function browserConnected() {
    if (waitsForBrowser) schedule(0);
  }

  /** Checks at once, unless a check runs; the budget and the pauses still apply. */
  function checkNow(): Promise<void> {
    return check();
  }

  /** Checks at once and reads every listing of the account, which can take minutes. */
  function readAll(): Promise<void> {
    readsAll = !running;
    return check();
  }

  return {
    state,
    refresh,
    enterHideout,
    tabOpened,
    browserConnected,
    checkNow,
    readAll,
    stop,
  };
}

export type StashReader = ReturnType<typeof createStashReader>;
