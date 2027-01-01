import { TradeResponseError } from "@/web/price-check/trade/trade-response";

/** A trade site fetch result with the fields `readListing` checks; the other fields stay as the site sent them. */
export interface StashFetchResult {
  id: string;
  /** True for a listing that was sold or removed. */
  gone?: unknown;
  item: Record<string, unknown> & { id: string; w: number; h: number };
  listing: Record<string, unknown> & {
    indexed: string;
    stash: { name: string; x: number; y: number };
  };
}

/** One listing of the user's account without a price, read from a fetch result. */
export interface StashListing {
  id: string;
  itemId: string;
  name: string;
  typeLine: string;
  baseType: string;
  rarity: string;
  stashName: string;
  x: number;
  y: number;
  w: number;
  h: number;
  indexed: string;
  /** When the site sent it, which is later than `indexed` for an item that it still lists. */
  readAt: number;
  raw: StashFetchResult;
}

/** The part of a search response the reader uses: the query id, the listing ids in order and the full count. */
export interface StashSearch {
  queryId: string;
  ids: string[];
  total: number;
  /** Whether the site counted every listing. Otherwise there are more, and the newest ones can be missing from `ids`. */
  isExact: boolean;
}

/** Which of the account's listings a search returns. */
export type ListingKind = "unpriced" | "priced";

/** A part of the account's listings: the lowest and highest item level or stack size, and the site's item category. */
export interface ItemGroup {
  levels?: [number, number];
  stacks?: [number, number];
  category?: string;
}

/** What a search of the account's listings returns: those without a price, of every item and newest first by default. */
export interface AccountSearch {
  kind?: ListingKind;
  group?: ItemGroup;
  oldestFirst?: boolean;
}

/** Returns the search for the account's listings. */
export function stashSearchBody(
  accountName: string,
  { kind = "unpriced", group = {}, oldestFirst = false }: AccountSearch = {},
) {
  const { levels, stacks, category } = group;
  return {
    query: {
      status: { option: "any" },
      filters: {
        trade_filters: {
          filters: {
            account: { input: accountName },
            // Without this filter the site returns the listings with a price
            ...(kind === "unpriced" && { sale_type: { option: kind } }),
          },
        },
        ...((levels || category) && {
          type_filters: {
            filters: {
              ...(levels && { ilvl: { min: levels[0], max: levels[1] } }),
              ...(category && { category: { option: category } }),
            },
          },
        }),
        ...(stacks && {
          misc_filters: {
            filters: { stack_size: { min: stacks[0], max: stacks[1] } },
          },
        }),
      },
    },
    sort: { indexed: oldestFirst ? "asc" : "desc" },
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Returns the query id, ids and total of a search response, and throws a TradeResponseError for another shape. */
export function readSearch(data: unknown, status: number): StashSearch {
  if (
    isRecord(data) &&
    typeof data.id === "string" &&
    Array.isArray(data.result) &&
    data.result.every((id) => typeof id === "string") &&
    isCount(data.total)
  ) {
    return {
      queryId: data.id,
      ids: data.result,
      total: data.total,
      isExact: data.inexact !== true,
    };
  }
  throw new TradeResponseError(
    "The trade site sent a search result without a query id, listing ids or a total.",
    status,
  );
}

function isStashFetchResult(value: unknown): value is StashFetchResult {
  if (!isRecord(value) || !isRecord(value.item) || !isRecord(value.listing)) {
    return false;
  }
  const { item, listing } = value;
  const stash = listing.stash;
  return (
    typeof value.id === "string" &&
    typeof item.id === "string" &&
    isCount(item.w) &&
    isCount(item.h) &&
    typeof listing.indexed === "string" &&
    isRecord(stash) &&
    typeof stash.name === "string" &&
    isCount(stash.x) &&
    isCount(stash.y)
  );
}

/** Returns the listing of a fetch result, or undefined when it is sold or lacks a field the reader needs. */
export function readListing(result: unknown): StashListing | undefined {
  if (!isStashFetchResult(result) || result.gone === true) return undefined;
  const { item, listing } = result;
  return {
    id: result.id,
    itemId: item.id,
    name: text(item.name),
    typeLine: text(item.typeLine),
    baseType: text(item.baseType),
    rarity: text(item.rarity),
    stashName: listing.stash.name,
    x: listing.stash.x,
    y: listing.stash.y,
    w: item.w,
    h: item.h,
    indexed: listing.indexed,
    readAt: Date.now(),
    raw: result,
  };
}
