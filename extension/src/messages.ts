/** The messages between the website's stash page and the extension. docs/dev/modules/extension.md describes them. */

import { isRecord, list } from "./json.ts";
import { type Plan, readPlan } from "./searches.ts";

/** The newest version of the messages that this extension reads. */
export const PROTOCOL = 2;
export const TO_EXTENSION = "kalandra-extension";
export const TO_PAGE = "kalandra-page";

const LONGEST_ACCOUNT = 60;
export const LONGEST_TEXT = 10_000;
/** The longest plan, which has room for about 66,000 listings. The website has the same number. */
export const LONGEST_NEXT = 1_000_000;
/** The most listings whose details the trade site returns for one request. */
const MOST_DETAILS = 10;
/** The IDs of listings and of searches. They become a part of an address too. */
const LISTING_ID = /^[\w-]{1,100}$/;
const QUERY_ID = /^[\w=-]{1,2000}$/;
const LONGEST_LEAGUE = 100;
/** What no part of an address can be or contain, also when it is encoded. */
const NOT_ONE_PART = /[/\\]|^\.\.?$/;
const ASCII_CODE = /%([0-7][\da-f])/gi;

export type Ask =
  | {
      ask: "find";
      id: number;
      account: string;
      league: string;
      /** The plan in the `next` of the answer before, or null for the first search. */
      from: Plan | null;
    }
  | {
      ask: "details";
      id: number;
      account: string;
      league: string;
      /** The `query` and up to 10 of the `ids` of one `found`. */
      query: string;
      ids: string[];
    }
  | {
      ask: "price";
      id: number;
      account: string;
      league: string;
      text: string;
      /** Whether an answer that the extension kept does not count. */
      again: boolean;
    }
  | { ask: "stop" }
  /** The script on the page sends it while an answer is open. */
  | { ask: "alive" };

/** How many of each currency one Divine Orb costs. */
export interface Rates {
  exalted?: number;
  chaos?: number;
}

/** A price in Divine Orbs, for the whole stack. Times are in milliseconds. */
export type ItemPrice =
  | {
      kind: "estimate";
      value: number;
      low: number;
      high: number;
      reliability?: "high" | "medium" | "low";
      /** Whether the item's high rolls can make it worth more. */
      atLeast?: true;
      at: number;
    }
  | { kind: "too-few"; at: number }
  | { kind: "unreadable" };

export interface Item {
  id: string;
  name: string;
  base?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  icon?: string;
  count?: number;
  level?: number;
  stats: string[];
  /** The price that the player set. */
  own?: { amount: number; currency: string };
  /** The item as the game copies it. Empty when it cannot be written. */
  text: string;
  price?: ItemPrice;
}

export interface Listing {
  tab: string;
  item: Item;
}

/** `price-file` says that Kalandra has no price file for the league, or that it did not load. */
export type Failure = "blocked" | "web-page" | "trade-site" | "price-file";

export type Answer =
  | { answer: "hello"; protocol: number; version: string }
  | {
      answer: "found";
      query: string;
      /** The listings that no search before returned. */
      ids: string[];
      total: number;
      /** Whether the account can have more listings than `total`, since the trade site has not counted all of them. */
      atLeast?: true;
      next: string | null;
    }
  | { answer: "listings"; listings: Listing[]; rates: Rates }
  | { answer: "price"; price: ItemPrice; rates: Rates }
  /** The extension waits for the trade site's limits until this time, and answers later. */
  | { answer: "waits"; until: number }
  /** The extension is still busy, for example with another stash page. */
  | { answer: "works" }
  /** `until` says when the trade site stops blocking, when that is known. */
  | { answer: "failed"; reason: Failure; until: number | null };

export type Reply = Answer & { id: number };

const isLine = (value: unknown, longest: number): value is string =>
  typeof value === "string" &&
  value !== "" &&
  value.length <= longest &&
  !/\p{Cc}/u.test(value);

/** Returns whether a league's name can be one part of an address, also for a site that decodes the address more than once. */
export function isLeague(name: string): boolean {
  if (!isLine(name, LONGEST_LEAGUE) || !name.isWellFormed()) return false;
  if (NOT_ONE_PART.test(name)) return false;
  const decoded = name.replace(ASCII_CODE, (_, code: string) =>
    String.fromCharCode(parseInt(code, 16)),
  );
  return decoded === name || isLeague(decoded);
}

/** Returns the IDs of a question for details, or null when one is wrong or the trade site would not answer for so many. */
function readIds(value: unknown): string[] | null {
  const ids = list(value).filter(
    (id): id is string => typeof id === "string" && LISTING_ID.test(id),
  );
  const isRight = ids.length > 0 && ids.length <= MOST_DETAILS;
  return isRight && ids.length === list(value).length ? ids : null;
}

/** Returns what the page asks for, or null for a message with a wrong field. */
export function readAsk(message: unknown): Ask | null {
  if (!isRecord(message)) return null;
  const { ask, id, account, league, from, query, text, again } = message;
  if (ask === "stop" || ask === "alive") return { ask };
  if (typeof id !== "number" || !isLine(account, LONGEST_ACCOUNT)) return null;
  if (typeof league !== "string" || !isLeague(league)) return null;
  if (ask === "find") {
    if (from === null) return { ask, id, account, league, from };
    if (typeof from !== "string" || from.length > LONGEST_NEXT) return null;
    const plan = readPlan(from);
    return plan && { ask, id, account, league, from: plan };
  }
  if (ask === "details") {
    const ids = readIds(message.ids);
    if (!ids || typeof query !== "string" || !QUERY_ID.test(query)) return null;
    return { ask, id, account, league, query, ids };
  }
  if (ask === "price") {
    const isText = typeof text === "string" && text.length <= LONGEST_TEXT;
    if (!isText || typeof again !== "boolean") return null;
    return { ask, id, account, league, text, again };
  }
  return null;
}
