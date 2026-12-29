/** Stands in for the trade site: the listings of one account and the offers of others, with the site's limits. */

import {
  FakeTradeSite,
  SAVED,
  type SavedResult,
} from "@specs/web/stash-prices/fake-trade-site";
import { isRecord } from "../src/json.ts";

export const ACCOUNT = "Sample#1234";
/** What the trade site returns for one search. */
const PER_SEARCH = 50;
const LEVELED = ["weapon", "armour", "accessory", "jewel", "flask", "map"];
const FILTERS = ["type_filters", "misc_filters"];

type Json = Record<string, unknown>;

interface Search {
  account: string | undefined;
  levels: { min: number; max: number } | undefined;
  stacks: { min: number; max: number } | undefined;
  category: string | undefined;
  rarity: string | undefined;
  oldestFirst: boolean;
}

const at = (value: unknown, ...keys: string[]): unknown =>
  keys.reduce<unknown>(
    (found, key) => (isRecord(found) ? found[key] : undefined),
    value,
  );

function readSearch(body: unknown): Search {
  const filters = at(body, "query", "filters");
  const type = at(filters, "type_filters", "filters");
  return {
    account: at(filters, "trade_filters", "filters", "account", "input") as
      | string
      | undefined,
    levels: at(type, "ilvl") as Search["levels"],
    stacks: at(
      filters,
      "misc_filters",
      "filters",
      "stack_size",
    ) as Search["stacks"],
    category: at(type, "category", "option") as string | undefined,
    rarity: at(type, "rarity", "option") as string | undefined,
    oldestFirst: at(body, "sort", "indexed") === "asc",
  };
}

export class FakeSite {
  /** Answers the searches and fetches of price checks. */
  readonly offers = new FakeTradeSite();
  /** The listings of ACCOUNT, the newest first. */
  listings: SavedResult[] = [];
  /** An answer that the site sends instead of data. */
  failure: Response | null = null;
  /** The headers of the next answers, instead of those of the stand-in. */
  headers: Record<string, string> = {};
  /** Whether all listings are of the same second, which the site then gives in no fixed order. */
  isTied = false;
  /** How many of the newest listings a search leaves out and does not count, as the real site did on 2026-12-28. */
  leftOut = 0;
  /** The category whose searches without a stack size leave them out too. All other searches with filters are exact. */
  leavesOutOf: string | null = null;
  searches: Search[] = [];
  fetched: string[][] = [];

  /** The category of a listing, as the site's filter names it. */
  static category = (item: Json) =>
    typeof item.category === "string" ? item.category : "";

  #matches({ item }: SavedResult, search: Search): boolean {
    const inRange = (value: unknown, range: Search["levels"]) =>
      !range || (Number(value) >= range.min && Number(value) <= range.max);
    const category = FakeSite.category(item);
    const { levels, stacks } = search;
    return (
      (!levels || LEVELED.includes(category.split(".")[0])) &&
      inRange(item.ilvl, levels) &&
      inRange(item.stackSize, stacks) &&
      (!search.category || category.startsWith(search.category)) &&
      (!search.rarity || item.rarity === search.rarity)
    );
  }

  answer = async (
    hostAndPath: string,
    init?: RequestInit,
  ): Promise<Response> => {
    if (this.failure) return this.failure.clone();
    const answer = await this.#answer(hostAndPath, init);
    for (const [name, value] of Object.entries(this.headers)) {
      answer.headers.set(name, value);
    }
    return answer;
  };

  async #answer(hostAndPath: string, init?: RequestInit): Promise<Response> {
    const body = typeof init?.body === "string" ? init.body : "{}";
    const search = readSearch(JSON.parse(body));
    if (search.account) {
      this.searches.push(search);
      const found =
        search.account === ACCOUNT
          ? this.listings.filter((listing) => this.#matches(listing, search))
          : [];
      const { category = null, stacks } = search;
      const isExact =
        this.leftOut === 0 ||
        (FILTERS.some((name) =>
          at(JSON.parse(body), "query", "filters", name),
        ) &&
          (category === null || category !== this.leavesOutOf || !!stacks));
      const known = isExact ? found : found.slice(this.leftOut);
      const ordered =
        search.oldestFirst && !this.isTied ? known.toReversed() : known;
      return Response.json({
        id: "account-query",
        result: ordered.slice(0, PER_SEARCH).map(({ id }) => id),
        total: known.length,
        ...(!isExact && { inexact: true }),
      });
    }
    if (hostAndPath.endsWith("query=account-query")) {
      const ids = (/fetch\/([^?]*)/.exec(hostAndPath)?.[1] ?? "").split(",");
      this.fetched.push(ids);
      const result = ids.map(
        (id) => this.listings.find((listing) => listing.id === id) ?? null,
      );
      return Response.json({ result });
    }
    return await this.offers.proxy(hostAndPath, init);
  }
}

/** Returns a copy of a saved listing, whose ID starts with `number`, with changes to its item. */
export function listingOf(
  number: number,
  changes: Json = {},
  saved: SavedResult = SAVED[0],
): SavedResult {
  const copy = structuredClone(saved);
  copy.id = `${String(number).padStart(12, "0")}${saved.id}`.slice(0, 64);
  Object.assign(copy.item, changes);
  return copy;
}
