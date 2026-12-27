import type { StashListing } from "./stash-listings";
import type { PauseReason } from "./stash-requests";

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
  /** The listings in the tab, newest first, at most the `maxItems` setting. */
  listings: StashListing[];
  /** The names of the tabs that hold the listings that were read, `listings` and the others. */
  tabs: string[];
  /** The count of the account's listings without a price that the last search reported. */
  total: number | null;
  /** How many of them are loaded. */
  read: number;
  /** Whether `readAll()` can load more: one search does not return every listing, and the tab has not reached the limit. */
  hasMore: boolean;
  /** Whether the tab has more loaded listings than the limit. */
  isCut: boolean;
  lastCheckAt: number | null;
  nextCheckAt: number | null;
}

export const NO_LISTINGS = {
  listings: [],
  tabs: [],
  total: null,
  read: 0,
  hasMore: false,
  isCut: false,
};
