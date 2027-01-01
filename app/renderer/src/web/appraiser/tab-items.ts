/** Finds the listings of the user's tab among the items that a picture of the open tab shows. */

import type { ListingPrice } from "@/web/stash-prices/price-item";
import type { ItemPlace } from "@/web/stash-prices/picture-items";
import { itemId } from "@/web/stash-prices/pricing-mode";

export type Listing = ItemPlace & { id: string };

/** The share of the listings that the picture must show for the open tab to be the user's. */
export const MIN_SEEN = 0.9;
/** Below this count of listings the picture must show nothing else, since other tabs can have an item at the same place. */
export const FEW_LISTINGS = 3;
/** The share of a listing's cells that the picture's items in it must fill, since one item can show as several parts. */
const MIN_FILLED = 0.5;
/**
 * The share of the listings that count for `isLikelyTab()`, and their least number, that the picture must show. Of 32,400
 * random tabs with the same kinds of items as the listings, 0.03% reached both.
 */
const MIN_LIKELY = 0.5;
const MIN_LIKELY_COUNT = 10;

function isWithin(part: ItemPlace, whole: ItemPlace): boolean {
  return (
    part.x >= whole.x &&
    part.y >= whole.y &&
    part.x + part.w <= whole.x + whole.w &&
    part.y + part.h <= whole.y + whole.h
  );
}

const cellsOf = ({ w, h }: ItemPlace) => w * h;
const sizeOf = ({ w, h }: ItemPlace) => `${w}x${h}`;
const placeOf = (item: ItemPlace) => `${item.x},${item.y} ${sizeOf(item)}`;

/** Returns the listing at each item of the picture, by `itemId()`, or null when the open tab is not the user's. */
export function matchTab(
  items: readonly ItemPlace[],
  listings: readonly Listing[],
): Map<string, string> | null {
  if (listings.length === 0) return null;
  const found = new Map<string, string>();
  let partCount = 0;
  for (const listing of listings) {
    const parts = items.filter((item) => isWithin(item, listing));
    const filled = parts.reduce((sum, part) => sum + cellsOf(part), 0);
    if (parts.length === 0 || filled < cellsOf(listing) * MIN_FILLED) continue;
    found.set(itemId(parts[0]), listing.id);
    partCount += parts.length;
  }
  if (found.size < listings.length * MIN_SEEN) return null;
  if (listings.length < FEW_LISTINGS && partCount < items.length) return null;
  return found;
}

/**
 * Returns whether a tab that does not match is probably still the user's: many listings have an item of their own size at
 * their place. Those of the most common size do not count, since two tabs full of rings look the same.
 */
export function isLikelyTab(
  items: readonly ItemPlace[],
  listings: readonly ItemPlace[],
): boolean {
  const counts = new Map<string, number>();
  for (const listing of listings) {
    const size = sizeOf(listing);
    counts.set(size, (counts.get(size) ?? 0) + 1);
  }
  const [mostCommon] = [...counts].sort(([, a], [, b]) => b - a);
  const others = listings.filter(
    (listing) => sizeOf(listing) !== mostCommon[0],
  );
  const places = new Set(items.map(placeOf));
  const seen = others.filter((listing) => places.has(placeOf(listing))).length;
  return seen >= MIN_LIKELY_COUNT && seen >= others.length * MIN_LIKELY;
}

/**
 * Returns the listing at each item that has its place and size, by `itemId()`, or null when the open tab is probably not the
 * user's. Where two listings have the same place and size, nothing tells which one the item is, so it has none.
 */
export function matchLikelyTab(
  items: readonly ItemPlace[],
  listings: readonly Listing[],
): Map<string, string> | null {
  if (!isLikelyTab(items, listings)) return null;
  const listedAt = new Map<string, string | null>();
  for (const listing of listings) {
    const place = placeOf(listing);
    listedAt.set(place, listedAt.has(place) ? null : listing.id);
  }
  return new Map(
    items.flatMap((item) => {
      const id = listedAt.get(placeOf(item));
      return id ? [[itemId(item), id] as const] : [];
    }),
  );
}

/** Returns the prices for the items of the picture. An item that waits or failed has none, so that a click prices it. */
export function pricesAt(
  found: ReadonlyMap<string, string>,
  prices: ReadonlyMap<string, ListingPrice>,
): Map<string, ListingPrice> {
  return new Map(
    [...found].flatMap(([id, listingId]) => {
      const price = prices.get(listingId);
      return price && price.status !== "queued" && price.status !== "failed"
        ? [[id, price] as const]
        : [];
    }),
  );
}
