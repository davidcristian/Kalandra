/** One check of the account's listings: the newest, the tab's older ones, and all others when the user asks for them. */

import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import { LEVELED, readRest } from "./full-read";
import type { ListingStore } from "./listing-store";
import { clampBudget, itemLimit, type ReaderSettings } from "./reader-settings";
import type { ItemGroup, StashSearch } from "./stash-listings";
import {
  holdRequest,
  longSearchCount,
  type PauseReason,
  sendFetch,
  sendSearch,
  sleep,
} from "./stash-requests";

// The trade site returns at most 10 listings per fetch request
const FETCH_SIZE = 10;

/** The time between two requests of a full read, so that it sends 20 of the 30 searches and 75 of the 100 fetches allowed in 5 minutes. */
export const FULL_SEARCH_MS = 15_000;
export const FULL_FETCH_MS = 4_000;

export type ReadEnd = "stopped" | "budget-reached" | PauseReason;

export interface AccountRead {
  store: ListingStore;
  settings: ReaderSettings;
  accountName: string;
  leagueId: string;
  /** The most older listings of the tab to read again. */
  recheck: number;
  /** Whether to read every listing, however many searches that takes. */
  readAll: boolean;
  /** The longest time a request waits for the user's price checks. */
  maxHoldMs: number;
  priceCheckShown: () => boolean;
  stopped: () => boolean;
  onSearch: (search: StashSearch) => void;
  /** Runs after each fetch, and before each request with the reason while it waits. */
  onProgress: (pause: PauseReason | null) => void;
}

/** Runs the check, and returns why it ended early, or null. */
export async function readAccount(check: AccountRead): Promise<ReadEnd | null> {
  const { store, settings, stopped, onProgress } = check;
  const readIds = new Set<string>();
  const checkDeadline = Date.now() + check.maxHoldMs;
  let isPaced = false;
  let searchedAt = Date.now();
  let fetchedAt = 0;

  /** Waits until a request can go out, and returns why it cannot. */
  async function hold(limiters: typeof RATE_LIMIT_RULES.FETCH, from: number) {
    if (isPaced && from > Date.now()) await sleep(from - Date.now());
    if (stopped()) return "stopped";
    return await holdRequest(limiters, {
      priceCheckShown: check.priceCheckShown,
      deadline: isPaced ? Date.now() + check.maxHoldMs : checkDeadline,
      stopped,
      onPause: onProgress,
    });
  }

  async function fetch(
    { queryId, ids }: Pick<StashSearch, "queryId" | "ids">,
    older = new Set<string>(),
  ): Promise<ReadEnd | null> {
    const unread = ids.filter((id) => !readIds.has(id));
    for (let start = 0; start < unread.length; start += FETCH_SIZE) {
      const end = await hold(RATE_LIMIT_RULES.FETCH, fetchedAt + FULL_FETCH_MS);
      if (end) return end;
      const chunk = unread.slice(start, start + FETCH_SIZE);
      fetchedAt = Date.now();
      const listings = await sendFetch(queryId, chunk);
      if (stopped()) return "stopped";
      for (const id of chunk) {
        const listing = listings.get(id) ?? null;
        readIds.add(id);
        if (older.has(id) && (!listing || listing.raw.listing.price)) {
          store.remove(id);
        } else {
          store.save(id, listing);
        }
      }
      onProgress(null);
    }
    return null;
  }

  async function searchGroup(
    group: ItemGroup,
    oldestFirst: boolean,
  ): Promise<StashSearch | ReadEnd | "enough"> {
    const inTab = store.inTab(settings.tabName).length;
    if (inTab >= itemLimit(settings)) return "enough";
    const end = await hold(
      RATE_LIMIT_RULES.SEARCH,
      searchedAt + FULL_SEARCH_MS,
    );
    if (end) return end;
    if ((longSearchCount() ?? 0) >= clampBudget(settings.searchBudget)) {
      return "budget-reached";
    }
    searchedAt = Date.now();
    const search = await sendSearch(check.accountName, check.leagueId, {
      group,
      oldestFirst,
    });
    return stopped() ? "stopped" : search;
  }

  /** Searches the newest listings: of all items, or of those with an item level when the site leaves out the newest of all. */
  async function searchNewest(): Promise<StashSearch | ReadEnd> {
    const all = await sendSearch(check.accountName, check.leagueId);
    if (stopped()) return "stopped";
    if (all.isExact) return all;
    const end = await hold(RATE_LIMIT_RULES.SEARCH, 0);
    if (end) return end;
    const leveled = await sendSearch(check.accountName, check.leagueId, {
      group: LEVELED,
    });
    if (stopped()) return "stopped";
    const total = Math.max(all.total, leveled.total);
    return { ...leveled, total, isExact: false };
  }

  const newest = await searchNewest();
  if (typeof newest === "string") return newest;
  store.setNewest(newest, settings.tabName);
  check.onSearch(newest);

  const older = store.toRecheck(settings.tabName, check.recheck);
  const end = await fetch(
    { queryId: newest.queryId, ids: [...newest.ids, ...older] },
    new Set(older),
  );
  if (end) return end;
  // One more search, for the oldest listings, reads the rest of an account with at most twice what a search returns
  const isNearlyRead =
    newest.isExact &&
    newest.total <= 2 * newest.ids.length &&
    store.count() < newest.total;
  if (!check.readAll && !isNearlyRead) return null;

  isPaced = true;
  const restEnd = await readRest<ReadEnd | "enough">(newest, {
    search: searchGroup,
    fetch,
    canSplit: check.readAll,
    known: () => {
      const items = store.listings().map(({ raw }) => raw.item);
      return {
        levels: items.map(({ ilvl }) => Number(ilvl)),
        stacks: items.map(({ stackSize }) => Number(stackSize)),
      };
    },
  });
  return restEnd === "enough" ? null : restEnd;
}
