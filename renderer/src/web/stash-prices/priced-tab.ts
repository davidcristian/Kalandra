import { computed, shallowRef } from "vue";
import { RATE_LIMIT_RULES } from "@/web/price-check/trade/common";
import { clampBudget, clampInterval } from "./reader-settings";
import type { StashListing } from "./stash-listings";
import type { ReaderSources } from "./stash-reader";
import {
  hasQueue,
  holdForFetch,
  longSearchCount,
  sendFetch,
  sendSearch,
  waitTime,
} from "./stash-requests";

/** The newest priced listings that a look reads: one fetch request. */
const READ = 10;

const hasPrice = ({ raw }: StashListing) => Boolean(raw.listing.price);

/** Creates the look for priced items in the user's tab, which the reader skips, after a check that found none it reads. */
export function createPricedLook(sources: ReaderSources) {
  /** The tab, account and league that the last look was for, and those of a tab with priced items. */
  let lookedFor: string | null = null;
  let lookedAt = 0;
  const foundFor = shallowRef<string | null>(null);

  const keyNow = () =>
    JSON.stringify([
      sources.leagueId() ?? "",
      sources.accountName().trim(),
      sources.settings().tabName,
    ]);

  /** Returns whether a request can go now, under the rules of the reader's own check. */
  function canSearch(): boolean {
    const { enabled, searchBudget } = sources.settings();
    return (
      enabled &&
      !sources.priceCheckShown() &&
      !hasQueue(RATE_LIMIT_RULES.SEARCH) &&
      (longSearchCount() ?? 0) < clampBudget(searchBudget) &&
      waitTime(RATE_LIMIT_RULES.SEARCH) === 0
    );
  }

  /** Looks at most once per interval for the same tab, and keeps the last result when the site cannot be asked. */
  async function look(): Promise<void> {
    const key = keyNow();
    const { tabName, intervalMinutes } = sources.settings();
    const interval = clampInterval(intervalMinutes) * 60_000;
    if (key === lookedFor && Date.now() - lookedAt < interval) return;
    if (!canSearch()) return;
    lookedFor = key;
    lookedAt = Date.now();
    try {
      const search = await sendSearch(
        sources.accountName().trim(),
        sources.leagueId() ?? "",
        { kind: "priced" },
      );
      const end = await holdForFetch({
        priceCheckShown: sources.priceCheckShown,
        deadline: lookedAt + interval,
        stopped: () => !sources.settings().enabled || keyNow() !== key,
        onPause: () => {},
      });
      if (end) return;
      const ids = search.ids.slice(0, READ);
      const listings = ids.length
        ? [...(await sendFetch(search.queryId, ids)).values()]
        : [];
      const isPriced = listings.some(
        (listing) => listing.stashName === tabName && hasPrice(listing),
      );
      foundFor.value = isPriced ? key : null;
    } catch (error) {
      console.warn("[stash-prices] The look for priced items failed:", error);
    }
  }

  return { look, isPriced: computed(() => foundFor.value === keyNow()) };
}
