/** Remembers what the user's tab looked like, so that it is still found while the trade site lists items that the user took out. */

import { looksLike, type ShownItem } from "@/web/stash-prices/item-look";
import { itemId } from "@/web/stash-prices/pricing-mode";
import { type Listing, matchLikelyTab, matchTab } from "./tab-items";

/** The share of the items in a picture that must look as their places did in the last pictures of the tab. */
const MIN_SAME = 0.9;
/**
 * How often the look must change from one of them to the next, down each column, since two tabs of jewels sorted by color
 * can look the same. Of 40,000 random other tabs of 10 kinds, none reached it, and up to 6.6% of a kind did without it.
 */
const MIN_CHANGES = 5;
/** The trade site lists a change after some minutes. An item that it still lists after this time is the one in the picture. */
const SITE_DELAY_MS = 15 * 60_000;
/** How long before a picture the site can have sent the listing of an item that no earlier picture showed, for `matchPart()`. */
const RECENT_MS = 60_000;

/** A listing, and when the trade site sent it. */
type ReadListing = Listing & { readAt: number };

/** Returns how often two items after each other, in the order in which the game fills a tab, do not look the same. */
function countChanges(items: readonly ShownItem[]): number {
  const inOrder = [...items].sort((a, b) => a.x - b.x || a.y - b.y);
  return inOrder.filter(
    (item, at) => at > 0 && !looksLike(item, inOrder[at - 1]),
  ).length;
}

/** The item that a picture showed for a listing. */
interface SeenItem {
  item: ShownItem;
  /** Whether a later picture showed its place without it. */
  isGone: boolean;
  /** False when an item was under the mouse, whose description can cover a part of this one. */
  isSure: boolean;
  /** The item that pictures showed at the place since then, which nothing tells to be this one, and the time of the first. */
  other: { item: ShownItem; since: number } | null;
}

/** Returns whether the item has the full size of its listing, since thin art can show as several items. */
const isWhole = ({ w, h }: ShownItem, listing: Listing) =>
  w === listing.w && h === listing.h;

/** Returns whether the site lists the item at another place since a picture showed it. */
const isMoved = ({ item }: SeenItem, now: ShownItem) =>
  itemId(item) !== itemId(now);

/** Returns whether the site listed the item long enough after the pictures began to show this look for it. */
const isConfirmed = (
  { other }: SeenItem,
  now: ShownItem,
  { readAt }: ReadListing,
) =>
  other !== null &&
  looksLike(now, other.item) &&
  readAt >= other.since + SITE_DELAY_MS;

const byPlace = (items: readonly ShownItem[]) =>
  new Map(items.map((item) => [itemId(item), item]));

export function createTabMemory() {
  /** The last item at each place of the tab, by `itemId()`. */
  let places = new Map<string, ShownItem>();
  /** The item of each listing, by the listing's id. */
  const seen = new Map<string, SeenItem>();
  /** The last picture, its time, and the place of each listing that the reader had then, by the listing's id. */
  let picture: readonly ShownItem[] | null = null;
  let takenAt = 0;
  let listedThen = new Map<string, string>();

  /** Returns the items that can be compared with their place before, and those of them that look the same. */
  function compare(items: readonly ShownItem[]) {
    const known = items.filter((item) => {
      const before = places.get(itemId(item));
      return item.look && (!before || before.look);
    });
    const same = known.filter((item) => {
      const before = places.get(itemId(item));
      return before !== undefined && looksLike(item, before);
    });
    return { same, isMost: same.length >= known.length * MIN_SAME };
  }

  function isSameTab(items: readonly ShownItem[]): boolean {
    const { same, isMost } = compare(items);
    return isMost && countChanges(same) >= MIN_CHANGES;
  }

  /** Returns the places of the items that look different than before, and whether most do, as in another tab. */
  function findSwapped(
    found: ReadonlyMap<string, string>,
    items: readonly ShownItem[],
    listings: readonly ReadListing[],
  ) {
    const shown = byPlace(items);
    const listingOf = new Map(listings.map((listing) => [listing.id, listing]));
    const swapped = new Set<string>();
    let [compared, different] = [0, 0];
    for (const [place, id] of found) {
      const [before, now] = [seen.get(id), shown.get(place)];
      const listing = listingOf.get(id);
      if (!before || !now?.look || !listing) continue;
      if (!isWhole(before.item, listing) || isMoved(before, now)) continue;
      const isSame =
        looksLike(now, before.item) || isConfirmed(before, now, listing);
      if (!isSame && before.isSure) swapped.add(place);
      // An item that was swapped before tells nothing about this picture
      if (before.isGone) continue;
      compared += 1;
      if (!isSame) different += 1;
    }
    return { swapped, isOtherTab: different > compared / 2 };
  }

  function forget() {
    places.clear();
    seen.clear();
  }

  return {
    /**
     * Returns the listing at each item, by `itemId()`, or null when the open tab is not the user's. An item that looks
     * different than the one of the listing has none. In a tab that only its look tells, an item has a listing only when
     * a picture showed the same look for that listing before.
     */
    match(
      items: readonly ShownItem[],
      listings: readonly ReadListing[],
    ): Map<string, string> | null {
      const found = matchTab(items, listings);
      if (found) {
        const { swapped, isOtherTab } = findSwapped(found, items, listings);
        if (isOtherTab) return found;
        return new Map([...found].filter(([place]) => !swapped.has(place)));
      }
      if (!isSameTab(items)) return null;
      const shown = byPlace(items);
      const isThere = (listing: Listing) => {
        const before = seen.get(listing.id);
        const now = shown.get(itemId(listing));
        if (!before || before.isGone || !now) return false;
        return looksLike(now, before.item) && isWhole(now, listing);
      };
      // A listing that no picture showed yet must have an item, as in any tab
      const left = listings.filter(
        (listing) => !seen.has(listing.id) || isThere(listing),
      );
      const sure = [...(matchTab(items, left) ?? [])].filter(([, id]) =>
        seen.has(id),
      );
      return sure.length > 0 ? new Map(sure) : null;
    },

    /**
     * Returns the listing at each item of a tab that `match()` does not find but that is probably the user's, or null without
     * any. An item has one when it looks as a picture showed it for that listing, or when the site has just sent the listing.
     */
    matchPart(
      items: readonly ShownItem[],
      listings: readonly ReadListing[],
    ): Map<string, string> | null {
      const found = matchLikelyTab(items, listings);
      if (!found) return null;
      const { swapped, isOtherTab } = findSwapped(found, items, listings);
      const shown = byPlace(items);
      const openedAt = items === picture ? takenAt : Date.now();
      const recent = new Set(
        listings
          .filter(({ readAt }) => readAt >= openedAt - RECENT_MS)
          .map(({ id }) => id),
      );
      const isKnown = (place: string, id: string) => {
        const [before, now] = [seen.get(id), shown.get(place)];
        return before && !before.isGone && now && looksLike(now, before.item);
      };
      const sure = [...found].filter(
        ([place, id]) =>
          (isOtherTab || !swapped.has(place)) &&
          (recent.has(id) || isKnown(place, id)),
      );
      return sure.length > 0 ? new Map(sure) : null;
    },

    /**
     * Keeps what a picture of the user's tab shows, with the listings that `match()` or `matchPart()` found in it. Call it for every
     * picture, also with null, since the listings of a later time can have another item in a place than the picture.
     */
    remember(
      items: readonly ShownItem[],
      found: ReadonlyMap<string, string> | null,
      listings: readonly ReadListing[],
    ): void {
      if (items !== picture) takenAt = Date.now();
      if (items !== picture || listedThen.size === 0) {
        listedThen = new Map(listings.map((one) => [one.id, itemId(one)]));
      }
      picture = items;
      if (!found) return;
      // Nothing tells which of the two tabs is the user's
      if (findSwapped(found, items, listings).isOtherTab) {
        forget();
        return;
      }
      if (!compare(items).isMost) places = new Map();
      const shown = byPlace(items);
      for (const [place, item] of shown) {
        if (item.look || !places.has(place)) places.set(place, item);
      }
      const isSure = items.every(({ look }) => look);
      const placeOf = new Map([...found].map(([place, id]) => [id, place]));
      for (const listing of listings) {
        const { id } = listing;
        const place = placeOf.get(id);
        const now = shown.get(place ?? itemId(listing));
        if (!now?.look || listedThen.get(id) !== itemId(listing)) continue;
        const before = seen.get(id);
        if (!before) {
          if (place === undefined) continue;
          seen.set(id, { item: now, isGone: false, isSure, other: null });
        } else if (!before.isGone && looksLike(now, before.item)) {
          // The site can list an item at a new place
          before.item = now;
          before.isSure ||= isSure;
          before.other = null;
        } else if (isConfirmed(before, now, listing)) {
          seen.set(id, { item: now, isGone: false, isSure, other: null });
        } else {
          if (!before.other || !looksLike(now, before.other.item)) {
            before.other = { item: now, since: takenAt };
          }
          // What the picture before showed tells nothing then, and what this one shows is not sure either
          if ((!before.isSure && isSure) || isMoved(before, now)) {
            Object.assign(before, { item: now, isGone: true, isSure });
          }
        }
      }
      for (const before of seen.values()) {
        const now = shown.get(itemId(before.item));
        const isCovered = now && !now.look;
        if (!isCovered && !(now && looksLike(now, before.item))) {
          before.isGone = true;
        }
      }
    },

    /** Forgets the items whose listings are gone. Call it for all new listings. */
    forgetUnlisted(listings: readonly Listing[]): void {
      const ids = new Set(listings.map(({ id }) => id));
      for (const id of seen.keys()) if (!ids.has(id)) seen.delete(id);
    },

    forget,
  };
}
