/** Builds the sample of a finished price check from what the trade site sent for it. */

import type {
  Json,
  PriceSample,
  SampleItem,
  SampleListing,
  ShownEstimate,
} from "@ipc/price-sample";
import type { Account } from "../trade/common";
import type { PricingResult } from "../trade/pathofexile-trade";
import { rawListing, whenReceived } from "../trade/raw-answers";
import { inDivines, suggestPrice } from "../trade/suggested-price";
import type { SearchResult, TradeRequest } from "../trade/trade-request";
import { RESULT_FIELDS } from "./listing-fields";
import { type Fields, pickFields } from "./pick-fields";

/** A search as it starts. The user can change the item and the filters while the site answers. */
export interface StartedSearch {
  item: SampleItem;
  request: TradeRequest;
  league: string;
}

/** What came back for a search. */
export interface SearchAnswers {
  answer: SearchResult;
  /** How many of the found listings the app asked for, from the first on. */
  asked: number;
  rows: readonly PricingResult[];
}

/** What only the running app knows. */
export type SampleSource = Pick<
  PriceSample,
  "id" | "check" | "search" | "app" | "site" | "language" | "realm"
>;

/** The filters of a search are Kalandra's own, so all of them are kept. */
const REQUEST_FIELDS: Fields = { "*": "keep" };
REQUEST_FIELDS["*"] = REQUEST_FIELDS;

export function buildSample(
  { item, request, league }: StartedSearch,
  { answer, asked, rows }: SearchAnswers,
  source: SampleSource,
  now: number,
): PriceSample {
  const unknown = new Set<string>();
  const ageOf = (sent: object) => now - (whenReceived(sent) ?? now);
  const sellers = new Map<string, number>();

  const loaded = new Map(rows.map((row) => [row.id, row]));
  const listings = answer.result
    .slice(0, asked)
    .map((id, at): SampleListing => {
      const row = loaded.get(id);
      const raw = row && rawListing(row);
      if (!row || !raw) return { at, is: "missing" };
      if (row.isMine) return { at, is: "own" };
      const { account } = raw.listing;
      if (!sellers.has(account.name)) {
        sellers.set(account.name, sellers.size + 1);
      }
      const { listing = null, item = null } = pickFields(
        raw,
        RESULT_FIELDS,
        "result",
        unknown,
      ) as Record<string, Json>;
      return {
        at,
        is: "loaded",
        age: ageOf(raw),
        seller: sellers.get(account.name) ?? 0,
        status: statusOf(account),
        gone: raw.gone === true,
        listing,
        item,
      };
    });

  return {
    version: 1,
    ...source,
    source: "price-check",
    league,
    age: ageOf(answer),
    item,
    request: pickFields(request, REQUEST_FIELDS, "request", unknown) ?? null,
    total: answer.total,
    inexact: answer.inexact === true,
    found: answer.result.slice(0, 100),
    listings,
    unknown: [...unknown].sort(),
  };
}

function statusOf({ online }: Account): "online" | "away" | "offline" {
  if (!online) return "offline";
  return online.status === "afk" ? "away" : "online";
}

/** Returns the estimate that the window shows for the search, and the rates it used. */
export function shownEstimate(
  { answer, rows }: SearchAnswers,
  now: number,
): ShownEstimate {
  const rates: Record<string, number> = {};
  for (const row of rows) {
    const price = rawListing(row)?.listing.price;
    const divines = inDivines(price, null) ?? row.priceDivines;
    if (price && divines) rates[price.currency] = divines / price.amount;
  }
  const estimate = suggestPrice(rows, answer.total, now);
  return { estimate: estimate && { ...estimate }, rates };
}
