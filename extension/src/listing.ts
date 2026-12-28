/** Turns a listing of the trade site into an item of the stash page. */

import { listingItemText } from "./item-text.ts";
import { isCount, isRecord, type Json, list, text } from "./json.ts";
import type { Item, Listing } from "./messages.ts";
import { statLines } from "./mod-text.ts";
import { knownPrice } from "./price.ts";

/** The addresses that the website fetches a picture from. It drops an item with another one. */
const PICTURE =
  /^https:\/\/web\.poecdn\.com\/gen\/image\/[\w-]{1,1000}\/[0-9a-f]{1,64}\/(?:[\w-]|%20){1,200}\.png$/;
/** The fields with the stat lines, in the order in which the game shows them. */
const STATS = [
  "enchantMods",
  "runeMods",
  "implicitMods",
  "fracturedMods",
  "explicitMods",
  "desecratedMods",
  "craftedMods",
];

function statsOf(item: Json): string[] {
  return STATS.flatMap((field) => list(item[field])).flatMap((line) =>
    statLines(isRecord(line) ? text(line.description) : text(line)),
  );
}

function ownPrice(price: unknown): Item["own"] {
  if (!isRecord(price)) return undefined;
  const { amount, currency } = price;
  const isPrice = typeof amount === "number" && amount > 0 && text(currency);
  return isPrice ? { amount, currency: text(currency) } : undefined;
}

/** Returns the item's own name and its base, or the name of its kind alone. */
function namesOf({
  name,
  typeLine,
  baseType,
}: Json): Pick<Item, "name" | "base"> {
  const kind = text(typeLine) || text(baseType);
  return text(name) ? { name: text(name), base: kind } : { name: kind };
}

/** Returns the item's text, and its price when it needs no search. */
function textAndPrice(
  item: Json,
  league: string,
): Pick<Item, "text" | "price"> {
  const written = listingItemText(item);
  if (written.isErr()) return { text: "", price: { kind: "unreadable" } };
  const price = knownPrice(written.value, league);
  return { text: written.value, ...(price && { price }) };
}

/** Returns the listing of a fetch result, or null when it is sold or lacks a field that the page needs. */
export function readListing(result: unknown, league: string): Listing | null {
  if (!isRecord(result) || result.gone === true) return null;
  const { id, item, listing } = result;
  if (!isRecord(item) || !isRecord(listing) || !isRecord(listing.stash)) {
    return null;
  }
  const { name: tab, x, y } = listing.stash;
  const { w, h, icon, stackSize, ilvl } = item;
  if (!text(id) || !text(tab)) return null;
  if (!isCount(x) || !isCount(y) || !isCount(w) || !isCount(h)) return null;
  const own = ownPrice(listing.price);
  return {
    tab: text(tab),
    item: {
      id: text(id),
      ...namesOf(item),
      x,
      y,
      w,
      h,
      ...(PICTURE.test(text(icon)) && { icon: text(icon) }),
      ...(isCount(stackSize) && stackSize > 0 && { count: stackSize }),
      ...(isCount(ilvl) && ilvl > 0 && { level: ilvl }),
      stats: statsOf(item),
      ...(own && { own }),
      ...textAndPrice(item, league),
    },
  };
}
