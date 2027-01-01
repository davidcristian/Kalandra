/** The prices that the user's account has on Kalandra's website, for items that are priced without a click. */

import { ACCOUNT_HEADER } from "@ipc/account";
import {
  MOST_HOURS,
  type PriceToSave,
  SAVED_PRICES_ROUTE,
  type SavedPrice,
  type SavedPricesAnswer,
  type SavedPricesQuestion,
} from "@ipc/saved-prices";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { ownFetch } from "@/web/background/own-server";
import { priceCheckDefault } from "@/web/price-check/default-settings";
import { priceCheckConfig } from "@/web/price-check/price-check-config";
import type { ListingPrice } from "@/web/stash-prices/price-item";

/** The settings that change what such a search asks for. The website's extension has the defaults. */
const SEARCH_SETTINGS = [
  "collapseListings",
  "activateStockFilter",
  "searchStatRange",
  "defaultAllSelected",
] as const;

export function clampHours(hours: number): number {
  return Math.min(Math.max(Math.round(hours) || 1, 1), MOST_HOURS);
}

/** Returns how many hours old a price can be. */
export const savedHours = () => clampHours(priceCheckConfig().savedPriceHours);

/** Returns whether the user wants to reuse their prices and is signed in. */
export function savesPrices(): boolean {
  return (
    priceCheckConfig().savedPrices && Host.account.value.status === "signed-in"
  );
}

/**
 * Returns the text that names an item: its league and the text that the game copies, which the website has too. Search
 * settings that the user changed are added, because they change the price.
 */
export function itemName(league: string, text: string): string {
  const settings = priceCheckConfig();
  const defaults = priceCheckDefault();
  const { realm } = AppConfig();
  const changed: Array<[string, unknown]> = SEARCH_SETTINGS.filter(
    (name) => settings[name] !== defaults[name],
  ).map((name) => [name, settings[name]]);
  if (realm !== "pc-ggg") changed.push(["realm", realm]);
  return JSON.stringify(
    changed.length > 0 ? [league, text, changed] : [league, text],
  );
}

function toSaved(price: ListingPrice): SavedPrice | null {
  if (price.status === "too-few") return { kind: "too-few" };
  if (price.status !== "priced") return null;
  const { value, low, high, reliability, isAtLeast } = price;
  if (!reliability && !isAtLeast) return null;
  return {
    kind: "estimate",
    value,
    low,
    high,
    ...(reliability && { reliability }),
    ...(isAtLeast && { atLeast: true }),
  };
}

function fromSaved(price: SavedPrice): ListingPrice {
  if (price.kind === "too-few") return { status: "too-few" };
  const { value, low, high, reliability = null, atLeast } = price;
  return {
    status: "priced",
    value,
    low,
    high,
    reliability,
    source: reliability ? "listings" : "price-file",
    ...(atLeast && { isAtLeast: true }),
  };
}

async function send(
  method: "POST" | "PUT",
  body: SavedPricesQuestion | PriceToSave,
): Promise<Response> {
  const response = await ownFetch(SAVED_PRICES_ROUTE, {
    method,
    headers: { [ACCOUNT_HEADER]: "1" },
    body: JSON.stringify(body),
  });
  // Main has logged the reason
  if (!response.ok) throw new Error(`main answered ${response.status}`);
  return response;
}

/** Returns the saved price of each item, in the same order, and none when the website does not help. */
export async function findSavedPrices(
  items: string[],
): Promise<Array<ListingPrice | null>> {
  const hours = savedHours();
  try {
    const response = await send("POST", { items, hours });
    const { prices } = (await response.json()) as SavedPricesAnswer;
    return prices.map((price) => price && fromSaved(price));
  } catch (error) {
    console.warn("[saved-prices] Cannot read them:", error);
    return items.map(() => null);
  }
}

/** Saves the price that a search found for an item. */
export async function savePrice(
  item: string,
  price: ListingPrice,
): Promise<void> {
  const saved = toSaved(price);
  if (!saved) return;
  try {
    await send("PUT", { item, price: saved });
  } catch (error) {
    console.warn("[saved-prices] Cannot save one:", error);
  }
}
