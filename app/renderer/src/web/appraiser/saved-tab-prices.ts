/** The prices that the user's account has already for the listings of the tab. */

import type { ParsedItem } from "@/parser";
import {
  findSavedPrices,
  itemName,
  savedHours,
  savePrice,
} from "@/web/saved-prices/saved-prices";
import type { ListingPrice } from "@/web/stash-prices/price-item";

export interface ReadListing {
  id: string;
  item: ParsedItem;
}

/** Asks for the saved price of each listing once, and again when older ones count, while `isOn()` is true, and saves those that a search finds. */
export function createSavedTabPrices(isOn: () => boolean) {
  /** The hours that counted when it asked for each listing, by the listing's id. */
  const asked = new Map<string, number>();
  return {
    /** Returns whether nobody asked for a saved price of a listing as old as the ones that count now. */
    isNew: (id: string) => isOn() && (asked.get(id) ?? 0) < savedHours(),
    /** Returns the saved prices of these listings, by the listing's id. */
    async find(
      league: string,
      listings: ReadListing[],
    ): Promise<Map<string, ListingPrice>> {
      const hours = savedHours();
      for (const { id } of listings) asked.set(id, hours);
      const names = listings.map(({ item }) => itemName(league, item.rawText));
      const found = await findSavedPrices(names);
      return new Map(
        listings.flatMap(({ id }, index) => {
          const price = found[index];
          return price ? [[id, price] as const] : [];
        }),
      );
    },
    save(league: string, item: ParsedItem, price: ListingPrice) {
      if (isOn()) void savePrice(itemName(league, item.rawText), price); // It logs its own failure
    },
    /** Forgets each listing that is not in the tab any more. */
    keepOnly(ids: ReadonlySet<string>) {
      for (const id of asked.keys()) if (!ids.has(id)) asked.delete(id);
    },
  };
}
