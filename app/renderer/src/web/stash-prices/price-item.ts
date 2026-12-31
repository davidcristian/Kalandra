/** Prices one item of the stash tab as the price check does: from the price file, or from the cheapest listings. */

import { ItemCategory, ItemRarity, type ParsedItem } from "@/parser";
import { usePoeninja } from "@/web/background/Prices";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { presetOptions } from "@/web/price-check/preset-options";
import type { SearchAnswers } from "@/web/price-check/sharing/build-sample";
import { apiToSatisfySearch } from "@/web/price-check/trade/common";
import {
  createTradeRequest,
  forgetTradeResults,
  type PricingResult,
  requestResults,
  requestTradeResultList,
} from "@/web/price-check/trade/pathofexile-trade";
import {
  type Reliability,
  suggestPrice,
} from "@/web/price-check/trade/suggested-price";
import type { TradeRequest } from "@/web/price-check/trade/trade-request";
import { UnreadableAnswerError } from "@/web/price-check/trade/trade-response";
import type { TradeSender } from "@/web/price-check/trade/trade-route";
import { getDetailsId } from "@/web/price-check/trends/getDetailsId";
import { enableHighRolls } from "./high-rolls";

/** The price of one item, or why it has none yet. */
export type ListingPrice =
  | { status: "queued" }
  | { status: "pricing" }
  | {
      status: "priced";
      /** In Divine Orbs, for the whole stack. */
      value: number;
      low: number;
      high: number;
      /** Null for a price from the price file, which has no reliability. */
      reliability: Reliability | null;
      source: "price-file" | "listings";
      /** Whether the item's high rolls can make it worth more, so that it never counts as trash. */
      isAtLeast?: true;
    }
  | { status: "too-few" }
  | { status: "cannot-read"; reason: string }
  | { status: "failed"; message: string };

/** The reason for an item that the price file does not price and that the trade site lists only in bulk. */
export const NO_ESTIMATE = "stash_prices.no_estimate";
const UNREADABLE = "stash_prices.unreadable";

// The price check reads the 20 cheapest listings first, two fetches, and its estimated value counts those
const COMPARED = 20;
const FETCH_SIZE = 10;

/** Returns the price check's estimate from the price file, for the whole stack, or undefined when the file has none. */
function fileEstimate(
  item: ParsedItem,
): Extract<ListingPrice, { status: "priced" }> | undefined {
  const query = getDetailsId(item);
  const entry = query && usePoeninja().findPriceByQuery(query);
  if (!entry) return undefined;
  const value = entry.primaryValue * (item.stackSize?.value ?? 1);
  return {
    status: "priced",
    value,
    low: value,
    high: value,
    reliability: null,
    source: "price-file",
  };
}

/**
 * Returns the price check's filters with its list of valuable stats, or undefined for a bulk exchange item. A magic item
 * gets those of the Pseudo tab, and not of the Base item tab that the price check window opens.
 */
function searchPreset(item: ParsedItem, league: string) {
  const { presets, active } = createPresets(item, {
    ...presetOptions({ league, currency: undefined, listingType: undefined }),
    valuableSelected: true,
  });
  const preset = presets.find((preset) => preset.id === active) ?? presets[0];
  return apiToSatisfySearch(item, preset.stats, preset.filters) === "bulk"
    ? undefined
    : preset;
}

/** Returns whether an item is a tablet whose modifiers set its price. The price file only looks at its base and rarity. */
function isTabletWithModifiers(item: ParsedItem): boolean {
  return (
    item.category === ItemCategory.Tablet &&
    (item.rarity === ItemRarity.Magic || item.rarity === ItemRarity.Rare) &&
    !item.isUnidentified
  );
}

/**
 * Returns the filters for an item that can be worth more than its price in the price file, or undefined for any other:
 * a tablet with modifiers, or a unique with high rolls.
 */
function presetBeyondFile(item: ParsedItem, league: string) {
  const isTablet = isTabletWithModifiers(item);
  if (!isTablet && item.rarity !== ItemRarity.Unique) return undefined;
  try {
    const preset = searchPreset(item, league);
    return preset && (isTablet || enableHighRolls(preset.stats))
      ? preset
      : undefined;
  } catch (error) {
    console.warn("[stash-prices] Cannot read the modifiers:", error);
    return undefined;
  }
}

/** Returns the price of an item that needs no search, from the price file or as one it cannot price, else undefined. */
export function priceWithoutSearch(
  item: ParsedItem,
  league: string,
): ListingPrice | undefined {
  try {
    const estimate = fileEstimate(item);
    if (estimate) return presetBeyondFile(item, league) ? undefined : estimate;
    if (searchPreset(item, league)) return undefined;
    return { status: "cannot-read", reason: NO_ESTIMATE };
  } catch (error) {
    console.warn("[stash-prices] Cannot build the item's filters:", error);
    return { status: "cannot-read", reason: UNREADABLE };
  }
}

/** What a search needs from the pricer: where to search, and the wait before each fetch, which returns why it ended. */
export interface SearchRequest<Hold extends string> {
  league: string;
  accountName: string;
  holdFetch: () => Promise<Hold | null>;
  /** What the User-Agent names as the sender: `main` by default. */
  sender?: TradeSender;
  /** Whether the answers that the price check keeps for 5 minutes do not count. */
  isAgain?: boolean;
  /** Gets the search that was sent and what came back, once every listing is there. */
  onFinished?: (body: TradeRequest, answers: SearchAnswers) => void;
  /** Whether a gem is compared only with gems of its own level. */
  exactGemLevel?: boolean;
}

/**
 * Searches the item with the price check's default filters and its list of valuable stats, fetches the 20 cheapest
 * listings and estimates a value from them, as the estimated value line does. Returns why it stopped when
 * `holdFetch` holds a fetch, and throws the trade site's errors, except for a second fetch without a readable listing. A
 * tablet is compared with others that have its modifiers. A unique with high rolls is compared with others that have
 * them, and keeps the price of the price file when too few do.
 */
export async function searchPrice<Hold extends string>(
  item: ParsedItem,
  request: SearchRequest<Hold>,
): Promise<ListingPrice | Hold> {
  const estimate = fileEstimate(item);
  const beyondFile = estimate && presetBeyondFile(item, request.league);
  const preset = beyondFile ?? searchPreset(item, request.league);
  if (!preset) return { status: "cannot-read", reason: NO_ESTIMATE };

  if (request.exactGemLevel && item.gemLevel !== undefined) {
    const { gemLevel } = item;
    preset.filters.gemLevel = {
      value: gemLevel,
      max: gemLevel,
      disabled: false,
    };
  }
  const body = createTradeRequest(preset.filters, preset.stats, item);
  if (request.isAgain) forgetTradeResults(body, request.league);
  const search = await requestTradeResultList(
    body,
    request.league,
    request.sender,
  );
  const ids = search.result.slice(0, COMPARED);
  const listings: PricingResult[] = [];
  for (let start = 0; start < ids.length; start += FETCH_SIZE) {
    const held = await request.holdFetch();
    if (held) return held;
    try {
      listings.push(
        ...(await requestResults(
          search.id,
          ids.slice(start, start + FETCH_SIZE),
          { accountName: request.accountName, sender: request.sender },
        )),
      );
    } catch (error) {
      const canKeepRows =
        error instanceof UnreadableAnswerError && listings.length > 0;
      if (!canKeepRows) throw error;
      break; // readFetchAnswer() has logged what is wrong
    }
  }

  request.onFinished?.(body, {
    answer: search,
    asked: ids.length,
    rows: listings,
  });

  const suggested = suggestPrice(listings, search.total);
  if (!suggested) {
    return beyondFile && item.rarity === ItemRarity.Unique
      ? { ...estimate, isAtLeast: true }
      : { status: "too-few" };
  }
  return {
    status: "priced",
    value: suggested.price,
    low: suggested.low,
    high: suggested.high,
    reliability: suggested.reliability,
    source: "listings",
  };
}
