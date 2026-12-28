/** Prices one item from its text, as the app's price check does. */

import { type ParsedItem, parseClipboard } from "@/parser";
import {
  type ListingPrice,
  priceWithoutSearch,
  searchPrice,
} from "@/web/stash-prices/price-item";
import { fetchTurn, type Job, searchTurn } from "./limits.ts";
import type { Ask, ItemPrice } from "./messages.ts";

const UNREADABLE: ItemPrice = { kind: "unreadable" };

function parse(text: string): ParsedItem | null {
  try {
    const item = parseClipboard(text);
    if (item.isOk()) return item.value;
    console.warn("Cannot read an item:", item.error);
  } catch (error) {
    console.warn("Cannot read an item:", error);
  }
  return null;
}

/** Returns the price as the page reads it. */
function toMessage(price: ListingPrice): ItemPrice {
  const at = Date.now();
  if (price.status === "too-few") return { kind: "too-few", at };
  if (price.status !== "priced") return UNREADABLE;
  const { value, low, high, reliability, isAtLeast } = price;
  return {
    kind: "estimate",
    value,
    low,
    high,
    ...(reliability && { reliability }),
    ...(isAtLeast && { atLeast: true }),
    at,
  };
}

/** Returns the price of an item that needs no search, and undefined for any other one. */
export function knownPrice(
  text: string,
  league: string,
): ItemPrice | undefined {
  const item = parse(text);
  if (!item) return UNREADABLE;
  const price = priceWithoutSearch(item, league);
  return price && toMessage(price);
}

/** Prices an item, with one search when it needs one. */
export async function priceItem(
  { text, league, account, again }: Extract<Ask, { ask: "price" }>,
  job: Job,
): Promise<ItemPrice> {
  const item = parse(text);
  if (!item) return UNREADABLE;
  const known = priceWithoutSearch(item, league);
  if (known) return toMessage(known);
  await searchTurn(job);
  const price = await searchPrice(item, {
    league,
    accountName: account,
    isAgain: again,
    holdFetch: async () => {
      await fetchTurn(job);
      return null;
    },
  });
  // A text says why `holdFetch` held a fetch, which the one above never does
  return typeof price === "string" ? UNREADABLE : toMessage(price);
}
