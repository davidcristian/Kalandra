import { DateTime } from "luxon";
import { tradeTag, preventQueueCreation, exchangeListingType } from "./common";
import {
  type ExchangeAnswer,
  type ExchangeListing,
  readExchangeAnswer,
} from "./read-answers";
import { sendTradeRequest, tradeLimits } from "./trade-route";
import { ItemFilters } from "../filters/interfaces";
import { ParsedItem } from "@/parser";
import { Cache } from "./Cache";

interface TradeRequest {
  engine: "new";
  query: {
    status: { option: "online" | "onlineleague" | "any" };
    have: string[];
    want: string[];
    minimum?: number;
    fulfillable?: null;
  };
  sort: { have: "asc" };
}

export interface PricingResult {
  id: string;
  relativeDate: string;
  exchangeAmount: number;
  itemAmount: number;
  stock: number;
  accountStatus: "offline" | "online" | "afk";
  isMine: boolean;
  accountName: string;
  ign: string;
}

const cache = new Cache();

async function requestTradeResultList(
  body: TradeRequest,
  leagueId: string,
): Promise<ExchangeAnswer> {
  let data = cache.get<ExchangeAnswer>([body, leagueId]);

  if (!data) {
    preventQueueCreation([{ count: 1, limiters: tradeLimits("EXCHANGE") }]);

    const response = await sendTradeRequest(
      "EXCHANGE",
      `exchange/${encodeURIComponent(leagueId)}`,
      {
        method: "POST",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );

    data = await readExchangeAnswer(response);

    cache.set<ExchangeAnswer>([body, leagueId], data);
  }

  return data;
}

function toPricingResult(
  result: ExchangeListing,
  opts: { accountName: string },
  offer: number,
): PricingResult {
  return {
    id: result.id,
    relativeDate:
      DateTime.fromISO(result.listing.indexed).toRelative({ style: "short" }) ??
      "",
    exchangeAmount: result.listing.offers[offer].exchange.amount,
    itemAmount: result.listing.offers[offer].item.amount,
    stock: result.listing.offers[offer].item.stock,
    isMine: result.listing.account.name === opts.accountName,
    ign: result.listing.account.lastCharacterName,
    accountName: result.listing.account.name,
    accountStatus: result.listing.account.online
      ? result.listing.account.online.status === "afk"
        ? "afk"
        : "online"
      : "offline",
  };
}

export interface BulkSearch {
  queryId: string;
  haveTag: string;
  total: number;
  listed: PricingResult[];
}

export function createTradeRequest(
  filters: ItemFilters,
  item: ParsedItem,
  have: string[],
): TradeRequest {
  return {
    engine: "new",
    query: {
      have,
      want: [tradeTag(item)].filter((tag) => tag !== undefined),
      status: {
        option: exchangeListingType(filters.trade.listingType),
      },
      minimum:
        filters.stackSize && !filters.stackSize.disabled
          ? filters.stackSize.value
          : undefined,
    },
    sort: { have: "asc" },
  };
}

const SHOW_RESULTS = 8;
const API_FETCH_LIMIT = 100;

export async function execBulkSearch(
  item: ParsedItem,
  filters: ItemFilters,
  have: string[],
  opts: { accountName: string },
): Promise<Array<BulkSearch | null>> {
  const query = await requestTradeResultList(
    createTradeRequest(filters, item, have),
    filters.trade.league,
  );

  const offer = 0;
  const results = query.listings.filter(
    (result) => result.listing.offers.length === 1,
  );

  const resultByHave = have.map((tradeTag) => {
    const resultsTag = results.filter(
      (result) => result.listing.offers[offer].exchange.currency === tradeTag,
    );

    const loadedOnDemand =
      tradeTag === "exalted" &&
      resultsTag.length < SHOW_RESULTS &&
      query.total > API_FETCH_LIMIT;
    if (loadedOnDemand) return null;

    const listed = resultsTag
      .sort(
        (a, b) =>
          a.listing.offers[offer].exchange.amount /
            a.listing.offers[offer].item.amount -
          b.listing.offers[offer].exchange.amount /
            b.listing.offers[offer].item.amount,
      )
      .slice(0, SHOW_RESULTS)
      .map((result) => toPricingResult(result, opts, offer));

    const chaosIsLoaded =
      tradeTag === "divine" &&
      resultsTag.length < results.length &&
      (results.length - resultsTag.length >= SHOW_RESULTS ||
        query.total <= API_FETCH_LIMIT);

    return {
      queryId: query.id,
      haveTag: tradeTag,
      // this is a best guess when making request with multiple `have` currencies
      total: chaosIsLoaded
        ? resultsTag.length
        : query.total - (results.length - resultsTag.length),
      listed,
    };
  });

  return resultByHave;
}
