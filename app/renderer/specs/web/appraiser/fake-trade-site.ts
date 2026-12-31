import fs from "fs";
import path from "path";
import type { RequestSender } from "@ipc/request-sender";

/** A saved fetch result, with the fields the tests change. */
export interface SavedResult {
  id: string;
  item: Record<string, unknown> & { id: string };
  listing: Record<string, unknown> & {
    stash: { name: string; x: number; y: number };
  };
}

/** The 21 saved listings of specs/docs/fetchResponses.json, each with its stash tab and item id. */
export const SAVED: SavedResult[] = JSON.parse(
  fs.readFileSync(
    path.resolve(__dirname, "../../docs/fetchResponses.json"),
    "utf8",
  ),
).result;

/** Returns a copy of a saved listing with another id, in the tab `tab`. */
export function copyOf(
  saved: SavedResult,
  id: string,
  tab: string,
): SavedResult {
  const copy = structuredClone(saved);
  copy.id = id;
  copy.item.id = id;
  copy.listing.stash.name = tab;
  return copy;
}

const SWITCH = "kalandra.ashoal.com/prices/switches.json";
const SEARCH = "www.pathofexile.com/api/trade2/search/";
const FETCH = "www.pathofexile.com/api/trade2/fetch/";

// The rules the trade site sent with a search on 2026-12-22 and with a fetch on 2026-10-28
const SEARCH_LIMITS = "5:10:60,15:60:300,30:300:1800,600:21600:3600";
const FETCH_LIMITS = "12:4:60,16:12:60,100:300:300,1000:10800:1800";

function headers(
  ip: string,
  ipState: string,
  account: string,
  accountState: string,
) {
  return {
    "x-rate-limit-rules": "Ip,Account",
    "x-rate-limit-ip": ip,
    "x-rate-limit-ip-state": ipState,
    "x-rate-limit-account": account,
    "x-rate-limit-account-state": accountState,
  };
}

interface Answer {
  status: number;
  body: string;
  headers?: Record<string, string>;
}

/** What the site answers to a request that needs a sign-in. */
const UNAUTHORIZED: Answer = {
  status: 401,
  body: '{"error":{"code":8,"message":"Unauthorized"}}',
};

/** What it answers to a search of an account without one, as reported on 2026-12-30. The status is a guess. */
export const TOO_COMPLEX: Answer = {
  status: 400,
  body: JSON.stringify({
    error: {
      code: 2,
      message:
        "Query is too complex. Please reduce the amount of filters used. Logging in will increase this limit.",
    },
  }),
};

/** Returns true for the reader's search of the account's listings, and false for a search of an item. */
function isAccountSearch(body: unknown): boolean {
  return JSON.stringify(body).includes('"account":');
}

/** Returns true for a listing with the category and the item level that an account search asks for. */
function isInGroup({ item }: SavedResult, body: unknown): boolean {
  const { query } = body as {
    query: {
      filters: {
        type_filters?: {
          filters: {
            ilvl?: { min: number; max: number };
            category?: { option: string };
          };
        };
        misc_filters?: {
          filters: { stack_size: { min: number; max: number } };
        };
      };
    };
  };
  const { ilvl, category } = query.filters.type_filters?.filters ?? {};
  const stacks = query.filters.misc_filters?.filters.stack_size;
  const level = Number(item.ilvl);
  const stack = Number(item.stackSize);
  return (
    (!ilvl || (level >= ilvl.min && level <= ilvl.max)) &&
    (!stacks || (stack >= stacks.min && stack <= stacks.max)) &&
    (!category || `${String(item.category)}.`.startsWith(`${category.option}.`))
  );
}

/** The most ids that the site returned for one search of an account on 2026-12-27. */
export const PAGE = 50;

/**
 * Responds to the searches and fetches of the reader from `listings`, the account's listings without a price, newest
 * first, and the searches of an item from `offers`, cheapest first. An account search returns the
 * first 50 ids, as the trade site does.
 */
export class FakeTradeSite {
  /** What it allows for searches, by default without a sign-in. */
  searchLimits = SEARCH_LIMITS;
  listings: SavedResult[] = SAVED.map((saved) => structuredClone(saved));
  offers: SavedResult[] = [];
  /** The account's listings with a price, newest first. */
  priced: SavedResult[] = [];
  /** How many listings an item search reports, when that is more than `offers`. */
  offersTotal: number | null = null;
  searches: Array<{ url: string; method?: string; body: unknown }> = [];
  fetches: string[][] = [];
  /** The sender of each search and fetch. */
  senders: Array<RequestSender | undefined> = [];
  /** The searches the site reports in its 6 hour window after a search. */
  searchesIn6Hours = 1;
  /** Whether the listings have one time, so that the oldest first can return some of the newest. */
  isTied = false;
  /** How many of the newest listings a search without filters leaves out and does not count, as on 2026-12-28. */
  leftOut = 0;
  /** An answer the site sends instead of data, such as an error. */
  failure: Answer | null = null;
  /** The senders with a sign-in when the site answers no other one, or null when it answers all. */
  signedIn: RequestSender[] | null = null;
  /** What the others get. */
  refusal = UNAUTHORIZED;
  /** What the server's switch file holds, or null while the server cannot be reached. */
  switchFile: { status: number; body: string } | null = {
    status: 200,
    body: '{"appraiser":true}',
  };

  /** How often the switch was read. */
  switchReads = 0;
  /** Runs after each fetch, before the reader reads the response. */
  afterFetch: (() => void) | null = null;

  proxy = async (
    hostAndPath: string,
    init?: RequestInit,
    sender?: RequestSender,
  ) => {
    if (hostAndPath === SWITCH) {
      this.switchReads++;
      if (!this.switchFile) throw new Error("offline");
      return this.answer(this.switchFile);
    }
    this.senders.push(sender);
    if (this.signedIn && !this.signedIn.includes(sender ?? "main")) {
      return this.answer(this.refusal);
    }
    if (hostAndPath.startsWith(SEARCH)) {
      this.searches.push({
        url: hostAndPath,
        method: init?.method,
        body: JSON.parse(String(init?.body)),
      });
      if (this.failure) return this.answer(this.failure);
      const { body } = this.searches[this.searches.length - 1];
      const isAccount = isAccountSearch(body);
      const isUnpriced = JSON.stringify(body).includes('"unpriced"');
      const ofAccount = isUnpriced ? this.listings : this.priced;
      const isInexact =
        isAccount &&
        this.leftOut > 0 &&
        !/"(type|misc)_filters"/.test(JSON.stringify(body));
      const found = isAccount
        ? ofAccount
            .filter((listing) => isInGroup(listing, body))
            .slice(isInexact ? this.leftOut : 0)
        : this.offers;
      if (JSON.stringify(body).includes('"indexed":"asc"')) {
        if (this.isTied) found.splice(0, Math.min(37, found.length - PAGE));
        else found.reverse();
      }
      const ids = found.map((listing) => listing.id);
      return this.answer({
        status: 200,
        body: JSON.stringify({
          id: `query-${this.searches.length}`,
          result: ids.slice(0, isAccount ? PAGE : 100),
          total: (!isAccount && this.offersTotal) || ids.length,
          ...(isInexact && { inexact: true }),
        }),
        headers: headers(
          this.searchLimits,
          `1:10:0,1:60:0,1:300:0,${this.searchesIn6Hours}:21600:0`,
          "3:5:60",
          "1:5:0",
        ),
      });
    }
    if (hostAndPath.startsWith(FETCH)) {
      const ids = hostAndPath.slice(FETCH.length).split("?")[0].split(",");
      this.fetches.push(ids);
      this.afterFetch?.();
      if (this.failure) return this.answer(this.failure);
      const result = ids.map(
        (id) =>
          [...this.listings, ...this.offers, ...this.priced].find(
            (listing) => listing.id === id,
          ) ?? null,
      );
      return this.answer({
        status: 200,
        body: JSON.stringify({ result }),
        headers: headers(
          FETCH_LIMITS,
          "1:4:0,1:12:0,1:300:0,1:10800:0",
          "6:4:10",
          "1:4:0",
        ),
      });
    }
    throw new Error(`The fake trade site has no answer for ${hostAndPath}`);
  };

  private answer({ status, body, headers }: Answer) {
    return new Response(body, { status, headers });
  }
}
