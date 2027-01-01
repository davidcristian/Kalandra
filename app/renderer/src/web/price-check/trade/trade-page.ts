import type { ParsedItem } from "@/parser";
import { AppConfig } from "@/web/Config";
import { tradeSite } from "@/web/trade-host";
import type { ItemFilters, StatFilter } from "../filters/interfaces";
import { getTradeEndpoint } from "./common";
import { canUseNewSite, usesNewSite } from "./search-site";
import { createTradeRequest as createExchangeRequest } from "./pathofexile-bulk";
import { createTradeRequest } from "./pathofexile-trade";

/** A search or a currency exchange that a page of the trade site can show. */
export interface TradePage {
  kind: "search" | "exchange";
  league: string;
  /** The value of the old site's `q` parameter. */
  oldQuery: object;
  /** The search that the new site's address contains. */
  query: object;
  /** The id of a search that was already sent. */
  id?: string;
}

/** Returns the page of an item search. */
export function searchPage(
  filters: ItemFilters,
  stats: StatFilter[],
  item: ParsedItem,
  id?: string,
): TradePage {
  const request = createTradeRequest(filters, stats, item);
  return {
    kind: "search",
    league: filters.trade.league,
    oldQuery: request,
    query: request.query,
    id,
  };
}

/** Returns the page of a currency exchange that pays with `have`. */
export function exchangePage(
  filters: ItemFilters,
  item: ParsedItem,
  have: string[],
): TradePage {
  const { query } = createExchangeRequest(filters, item, have);
  return {
    kind: "exchange",
    league: filters.trade.league,
    oldQuery: { exchange: query },
    query,
  };
}

/**
 * Returns the page's address for the built-in browser: on the site that gets the searches, since they use the sign-in of
 * its host.
 */
export async function builtInBrowserLink(page: TradePage): Promise<string> {
  return usesNewSite() ? await defaultBrowserLink(page) : oldSiteLink(page);
}

function oldSiteLink(page: TradePage): string {
  const address = `https://${getTradeEndpoint()}/trade2/${page.kind}/poe2/${encodeURIComponent(page.league)}`;
  return page.id === undefined
    ? `${address}?q=${JSON.stringify(page.oldQuery)}`
    : `${address}/${page.id}`;
}

/** Returns the page's address for the default browser: on the new site, unless its setting is shown and off. */
export async function defaultBrowserLink(page: TradePage): Promise<string> {
  const site =
    canUseNewSite() && !usesNewSite()
      ? `https://${getTradeEndpoint()}/trade2`
      : tradeSite(AppConfig());
  if (site === undefined) return oldSiteLink(page);
  const id = page.id ?? (await encodeQuery(page.query));
  return `${site}/${page.kind}/poe2/${encodeURIComponent(page.league)}/${id}`;
}

/**
 * Encodes a search as both sites do in their own addresses. The new site ignores the `q` parameter, and on Windows
 * Electron opens an address of at most 2081 characters, which a search with many stats exceeds in that parameter.
 */
async function encodeQuery(query: object): Promise<string> {
  const gzip = new Blob([JSON.stringify(query)])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(gzip).arrayBuffer());
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
