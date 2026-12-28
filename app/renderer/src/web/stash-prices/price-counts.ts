import type { ListingPrice } from "./price-item";

/** How many items of the picture have their result, a price or the reason for none. */
export interface PriceCounts {
  done: number;
  total: number;
}

/** Counts the items that wait for nothing more. */
export function countDone(prices: ReadonlyMap<string, ListingPrice>): number {
  return [...prices.values()].filter(({ status }) =>
    ["priced", "too-few", "cannot-read"].includes(status),
  ).length;
}
