/** Finds the listings of an account with one search, and loads the details of up to 10 with one request. */

import {
  adjustRateLimits,
  getTradeEndpoint,
  RATE_LIMIT_RULES,
} from "@/web/price-check/trade/common";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import {
  readTradeData,
  TradeResponseError,
} from "@/web/price-check/trade/trade-response";
import { Host } from "./app/host.ts";
import type { Group } from "./groups.ts";
import { isCount, list, text } from "./json.ts";
import { fetchTurn, type Job, searchTurn } from "./limits.ts";
import { readListing } from "./listing.ts";
import type { Answer, Ask, Listing } from "./messages.ts";
import {
  type Found,
  idStart,
  newPlan,
  readPlan,
  type Step,
  stepsAfter,
  writePlan,
} from "./searches.ts";

const typeFilters = ({ levels, category, rarity }: Group) => ({
  ...(levels && { ilvl: { min: levels[0], max: levels[1] } }),
  ...(category && { category: { option: category } }),
  ...(rarity && { rarity: { option: rarity } }),
});

/** Returns the search for a group of the account's listings, those without a price of the player included. */
function searchBody(account: string, { group, oldestFirst }: Step) {
  const type = typeFilters(group);
  const { stacks } = group;
  return {
    query: {
      status: { option: "any" },
      filters: {
        trade_filters: {
          filters: {
            account: { input: account },
            sale_type: { option: "any" },
          },
        },
        ...(Object.keys(type).length > 0 && {
          type_filters: { filters: type },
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

async function sendSearch(
  { account, league }: Extract<Ask, { ask: "find" }>,
  step: Step,
): Promise<Found & { query: string }> {
  await RateLimiter.waitMulti(RATE_LIMIT_RULES.SEARCH);
  const response = await Host.proxy(
    `${getTradeEndpoint()}/api/trade2/search/${league}`,
    {
      method: "POST",
      headers: {
        "Accept": "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(searchBody(account, step)),
    },
  );
  adjustRateLimits(RATE_LIMIT_RULES.SEARCH, response.headers);
  const { id, result, total, inexact } =
    await readTradeData<Record<string, unknown>>(response);
  const ids = list(result).map(text).filter(Boolean);
  if (!text(id) || !Array.isArray(result) || !isCount(total)) {
    throw new TradeResponseError(
      "The trade site sent a search result without an ID, listings or a total.",
      response.status,
    );
  }
  return { query: text(id), ids, total, isExact: inexact !== true };
}

/** Sends the next search for the account's listings, and returns the IDs that no search returned before. */
export async function findListings(
  ask: Extract<Ask, { ask: "find" }>,
  job: Job,
): Promise<Omit<Extract<Answer, { answer: "found" }>, "answer">> {
  const plan = (ask.from === null ? null : readPlan(ask.from)) ?? newPlan();
  const [step, ...later] = plan.steps;
  await searchTurn(job);
  const found = await sendSearch(ask, step);
  const seen = new Set(plan.seen);
  const ids = found.ids.filter((id) => !seen.has(idStart(id)));
  for (const id of ids) seen.add(idStart(id));
  const total = Math.max(plan.total, found.total, seen.size);
  const steps = [...stepsAfter(step, found), ...later];
  return {
    query: found.query,
    ids,
    total,
    next: writePlan({ steps, seen: [...seen], total }),
  };
}

/** Loads the details of listings that a search found. Those that were sold since then are left out. */
export async function loadDetails(
  { ids, query, league }: Extract<Ask, { ask: "details" }>,
  job: Job,
): Promise<Listing[]> {
  await fetchTurn(job);
  await RateLimiter.waitMulti(RATE_LIMIT_RULES.FETCH);
  const response = await Host.proxy(
    `${getTradeEndpoint()}/api/trade2/fetch/${ids.join(",")}?query=${encodeURIComponent(query)}`,
  );
  adjustRateLimits(RATE_LIMIT_RULES.FETCH, response.headers);
  const { result } = await readTradeData<{ result?: unknown }>(response);
  return list(result)
    .map((listing) => readListing(listing, league))
    .filter((listing) => listing !== null);
}
