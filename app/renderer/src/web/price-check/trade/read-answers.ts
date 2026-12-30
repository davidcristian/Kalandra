/** Checks the form of what the trade site answers before the price check uses or keeps it. */

import { logToMain } from "@/web/background/log-to-main";
import type { Account } from "./common";
import type { FetchResult } from "./fetch-result";
import type { SearchResult } from "./trade-request";
import { readTradeData, UnreadableAnswerError } from "./trade-response";

/** A listing of the currency exchange. */
export interface ExchangeListing {
  id: string;
  listing: {
    indexed: string;
    offers: Array<{
      exchange: { currency: string; amount: number };
      item: { amount: number; stock: number };
    }>;
    account: Account;
  };
}

/** What an exchange search found, with the listings that can be read. */
export interface ExchangeAnswer {
  id: string;
  total: number;
  listings: ExchangeListing[];
}

type Check = (value: unknown) => boolean;
/** What the value at each path must be. */
type Form = Record<string, Check>;
type SentResponse = Parameters<typeof readTradeData>[0];

/** A list passes too, since a server can write an object without keys as one. */
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const isText: Check = (value) => typeof value === "string";
const isNumber: Check = (value) => Number.isFinite(value);
const isCount: Check = (value) => Number.isInteger(value) && Number(value) >= 0;
const isList: Check = (value) => Array.isArray(value);

const optional =
  (check: Check): Check =>
  (value) =>
    value === undefined || value === null || check(value);
const listOf =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);
const has =
  (form: Form): Check =>
  (value) =>
    isObject(value) && wrongPath(value, form) === undefined;

const SEARCH: Form = { id: isText, result: listOf(isText), total: isCount };
const FETCH: Form = { result: isList };
const EXCHANGE: Form = { id: isText, result: isObject, total: isCount };

/** What `requestResults()` reads of a listing. It shows a listing without its tooltip when the rest cannot be read. */
const LISTING: Form = {
  "id": isText,
  "listing.indexed": isText,
  "listing.account.name": isText,
  "listing.price": optional(has({ amount: isNumber, currency: isText })),
  "item": isObject,
  "item.stackSize": optional(isNumber),
  "item.properties": optional(listOf(has({ values: listOf(isList) }))),
  "item.gemSockets": optional(isList),
  "item.socketedItems": optional(listOf(has({ gemSockets: optional(isList) }))),
};
const EXCHANGE_LISTING: Form = {
  "id": isText,
  "listing.indexed": isText,
  "listing.account.name": isText,
  "listing.offers": listOf(
    has({
      "exchange.currency": isText,
      "exchange.amount": isNumber,
      "item.amount": isNumber,
      "item.stock": isNumber,
    }),
  ),
};

function valueAt(source: unknown, path: string): unknown {
  let value = source;
  for (const key of path.split(".")) {
    value = isObject(value) ? value[key] : undefined;
  }
  return value;
}

/** Returns the first path of the form whose value fails its check. */
function wrongPath(source: unknown, form: Form): string | undefined {
  return Object.keys(form).find((path) => !form[path](valueAt(source, path)));
}

/** Returns the data of a response in this form, or logs what is wrong with it and throws an UnreadableAnswerError. */
async function readAnswer<T>(
  response: SentResponse,
  kind: string,
  form: Form,
): Promise<T> {
  const data = await readTradeData<T>(response);
  const wrong = wrongPath(data, form);
  if (wrong === undefined) return data;
  logToMain(
    "warn",
    `Cannot read the trade site's answer to a ${kind} (status ${response.status}), missing or of another form: ${wrong}`,
  );
  throw new UnreadableAnswerError(response.status);
}

/**
 * Returns the listings in this form, and logs how many others there are and what is wrong with them. Throws an
 * UnreadableAnswerError when the site sent listings and none is in this form.
 */
function readListings<T>(listings: unknown[], form: Form, status: number): T[] {
  const wrong = new Set<string>();
  const readable = listings.filter((listing): listing is T => {
    const path = wrongPath(listing, form);
    if (path !== undefined) wrong.add(path);
    return path === undefined;
  });
  if (readable.length < listings.length) {
    const count = listings.length - readable.length;
    logToMain(
      "warn",
      `Left out ${count} of ${listings.length} listings of the trade site, missing or of another form: ${[...wrong].join(", ")}`,
    );
    if (readable.length === 0) throw new UnreadableAnswerError(status);
  }
  return readable;
}

/** Returns the answer to an item search. */
export async function readSearchAnswer(
  response: SentResponse,
): Promise<SearchResult> {
  return await readAnswer<SearchResult>(response, "search", SEARCH);
}

/** Returns the readable listings of the answer to a fetch, in which null stands for a listing that is gone. */
export async function readFetchAnswer(
  response: SentResponse,
): Promise<FetchResult[]> {
  const { result } = await readAnswer<{ result: unknown[] }>(
    response,
    "fetch",
    FETCH,
  );
  return readListings<FetchResult>(
    result.filter((listing) => listing !== null),
    LISTING,
    response.status,
  );
}

/** Returns the answer to a search of the currency exchange. */
export async function readExchangeAnswer(
  response: SentResponse,
): Promise<ExchangeAnswer> {
  const { id, total, result } = await readAnswer<{
    id: string;
    total: number;
    result: object;
  }>(response, "currency exchange search", EXCHANGE);
  const listings = readListings<ExchangeListing>(
    Object.values(result),
    EXCHANGE_LISTING,
    response.status,
  );
  return { id, total, listings };
}
