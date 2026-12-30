import { ParsedItem } from "@/parser";
import { AppConfig } from "@/web/Config";
import { shallowRef, computed, shallowReactive } from "vue";
import { ItemFilters, StatFilter } from "../filters/interfaces";
import {
  PricingResult,
  createTradeRequest,
  requestTradeResultList,
  requestResults,
} from "@/web/price-check/trade/pathofexile-trade";
import type { SearchResult } from "./trade-request";
import { UnreadableAnswerError } from "./trade-response";
import { startSample } from "../sharing/share-search";

const API_FETCH_LIMIT = 100;
const PART_SIZE = 10;
const MIN_NOT_GROUPED = 7;
const MIN_GROUPED = 10;

export function useTradeApi() {
  let searchId = 0;
  const error = shallowRef<string | null>(null);
  const searchResult = shallowRef<SearchResult | null>(null);
  const fetchResults = shallowRef<PricingResult[]>([]);

  const groupedResults = computed(() => {
    const out: Array<PricingResult & { listedTimes: number }> = [];
    for (const result of fetchResults.value) {
      if (result == null) break;
      if (out.length === 0) {
        out.push({ listedTimes: 1, ...result });
        continue;
      }
      const existingRes = out.find(
        (added, idx) =>
          (added.accountName === result.accountName &&
            added.priceCurrency === result.priceCurrency &&
            added.priceAmount === result.priceAmount) ||
          (added.accountName === result.accountName && out.length - idx <= 2), // last or prev
      );
      if (existingRes) {
        if (existingRes.stackSize) {
          existingRes.stackSize += result.stackSize ?? 0;
        } else {
          existingRes.listedTimes += 1;
        }
      } else {
        out.push({ listedTimes: 1, ...result });
      }
    }
    return out;
  });

  /** Drops the shown results and those of a search that still runs. */
  function clear() {
    searchId += 1;
    error.value = null;
    searchResult.value = null;
    fetchResults.value = [];
  }

  async function search(
    filters: ItemFilters,
    stats: StatFilter[],
    item: ParsedItem,
  ) {
    clear();
    const _searchId = searchId;
    try {
      const _fetchResults: PricingResult[] = shallowReactive([]);
      fetchResults.value = _fetchResults;

      const request = createTradeRequest(filters, stats, item);
      const { league } = filters.trade;
      const share = startSample(item, request, league, "price-check");
      const _searchResult = await requestTradeResultList(request, league);
      if (_searchId !== searchId) {
        return;
      }
      searchResult.value = _searchResult;

      /**
       * Adds the rows of the listings from `start` on, after those of the part before. Returns false when none of them can
       * be read and there are rows already, which stay.
       */
      async function loadPart(
        start: number,
        before?: Promise<boolean>,
      ): Promise<boolean> {
        const ids = _searchResult.result.slice(start, start + PART_SIZE);
        if (ids.length === 0) return true;
        try {
          const results = await requestResults(_searchResult.id, ids, {
            accountName: AppConfig().accountName,
          });
          await before;
          _fetchResults.push(...results);
          return true;
        } catch (err) {
          await before;
          const canKeepRows =
            err instanceof UnreadableAnswerError && _fetchResults.length > 0;
          if (!canKeepRows) throw err;
          return false; // readFetchAnswer() has logged what is wrong
        }
      }

      // first two req are parallel, then sequential on demand
      const first = loadPart(0);
      const loaded = await Promise.all([first, loadPart(PART_SIZE, first)]);
      let canLoadMore = !loaded.includes(false);

      let fetched = 2 * PART_SIZE;
      async function fetchMore(): Promise<void> {
        if (_searchId !== searchId) return;
        const totalGrouped = groupedResults.value.length;
        const totalNotGrouped = groupedResults.value.reduce(
          (len, res) => (res.listedTimes <= 2 ? len + 1 : len),
          0,
        );
        if (
          canLoadMore &&
          (totalNotGrouped < MIN_NOT_GROUPED || totalGrouped < MIN_GROUPED) &&
          fetched < _searchResult.result.length &&
          fetched < API_FETCH_LIMIT
        ) {
          canLoadMore = await loadPart(fetched);
          fetched += PART_SIZE;
          await fetchMore();
        }
      }
      await fetchMore();
      if (_searchId !== searchId) return;
      share?.({ answer: _searchResult, asked: fetched, rows: _fetchResults });
    } catch (err) {
      if (_searchId === searchId) {
        error.value = (err as Error).message;
      }
    }
  }

  return { error, searchResult, groupedResults, search, clear };
}
