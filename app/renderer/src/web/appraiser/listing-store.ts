import type { StashListing, StashSearch } from "./stash-listings";

interface KnownListing {
  /** The listing, or null when the fetch had no readable listing for its id. */
  listing: StashListing | null;
  readAt: number;
}

/** Creates the list of the account's listings that were read, which keeps those that a search no longer returns. */
export function createListingStore() {
  const known = new Map<string, KnownListing>();
  let newest: string[] = [];

  const count = () => new Set([...newest, ...known.keys()]).size;

  /** Returns the known listings that the last search did not return. */
  function older(): Array<[string, KnownListing]> {
    const inSearch = new Set(newest);
    return [...known].filter(([id]) => !inSearch.has(id));
  }

  /** Takes a new search: forgets what it shows to be gone, and listings of other tabs while more are kept than exist. */
  function setNewest({ ids, total, isExact }: StashSearch, tabName: string) {
    newest = ids;
    const isComplete = isExact && ids.length >= total;
    for (const [id, { listing }] of older()) {
      if (!isComplete && count() <= total) return;
      if (isComplete || listing?.stashName !== tabName) known.delete(id);
    }
  }

  /** Returns at most `limit` listings of the tab that the last search did not return, those read longest ago first. */
  function toRecheck(tabName: string, limit: number): string[] {
    return older()
      .filter(([, { listing }]) => listing?.stashName === tabName)
      .sort(([, a], [, b]) => a.readAt - b.readAt)
      .slice(0, limit)
      .map(([id]) => id);
  }

  /** Returns the readable listings, newest first. */
  function listings(): StashListing[] {
    const read = (ids: string[]) =>
      ids.flatMap((id) => known.get(id)?.listing ?? []);
    const others = read(older().map(([id]) => id)).sort(
      (a, b) => Date.parse(b.indexed) - Date.parse(a.indexed),
    );
    return [...read(newest), ...others];
  }

  /** Returns the readable listings of the tab, newest first. */
  const inTab = (tabName: string) =>
    listings().filter(({ stashName }) => stashName === tabName);

  return {
    count,
    inTab,
    /** The count of the ids that the last search returned. */
    inSearch: () => newest.length,
    setNewest,
    toRecheck,
    listings,
    save(id: string, listing: StashListing | null) {
      known.set(id, { listing, readAt: Date.now() });
    },
    remove(id: string) {
      known.delete(id);
    },
    clear() {
      known.clear();
      newest = [];
    },
  };
}

export type ListingStore = ReturnType<typeof createListingStore>;
