/** Prices the items that the user clicks in the picture of the stash tab, from the text that the game copies. */

import { computed, shallowReactive } from "vue";
import type { ParsedItem } from "@/parser";
import { parseClipboard } from "@/parser";
import type { ListingPrice } from "./price-item";
import type { createSearchQueue } from "./search-queue";

export interface PictureSources {
  leagueId: () => string | undefined;
  /** Returns the price of an item that needs no search, or undefined. */
  withoutSearch: (item: ParsedItem, league: string) => ListingPrice | undefined;
  queue: ReturnType<typeof createSearchQueue<ParsedItem>>;
}

/** Creates the pricer of the clicked items: the click copies the item, and its text gives the price. */
export function createPicturePricer({
  leagueId,
  withoutSearch,
  queue,
}: PictureSources) {
  /** What is known of each clicked item: a result, or the item that the queue searches. */
  const state = shallowReactive({
    clicked: new Map<string, ListingPrice | ParsedItem>() as ReadonlyMap<
      string,
      ListingPrice | ParsedItem
    >,
  });

  function set(id: string, result: ListingPrice | ParsedItem) {
    state.clicked = new Map(state.clicked).set(id, result);
  }

  function searched(item: ParsedItem): ListingPrice | undefined {
    const price = queue.priceOf(item);
    if (price?.status === "searching") return { status: "pricing" };
    if (queue.isQueued(item)) return { status: "queued" };
    return price;
  }

  /** The price of each clicked item; one without an entry can be clicked. */
  const prices = computed<ReadonlyMap<string, ListingPrice>>(
    () =>
      new Map(
        [...state.clicked].flatMap(([id, result]) => {
          const price = "status" in result ? result : searched(result);
          return price ? [[id, price] as const] : [];
        }),
      ),
  );

  return {
    prices,
    /** Notes that the game copies an item now. Returns false for one that has a price or waits for it. */
    startCopy(id: string): boolean {
      const status = prices.value.get(id)?.status;
      if (status !== undefined && status !== "failed") return false;
      set(id, { status: "pricing" });
      return true;
    },
    /** Searches an item with a price again. Returns true for one without a search, which needs another copy. */
    reprice(id: string): boolean {
      const known = state.clicked.get(id);
      if (!known) return false;
      if ("status" in known) {
        if (known.status === "pricing") return false;
        set(id, { status: "pricing" });
        return true;
      }
      queue.askAgain(known);
      return false;
    },
    /** Prices an item from its text, or notes that the game copied none. */
    copied(id: string, text: string | null) {
      const known = state.clicked.get(id);
      if (!known || !("status" in known) || known.status !== "pricing") return;
      const league = leagueId();
      if (text === null || !league) {
        set(id, { status: "failed", message: "" });
        return;
      }
      const item = parseClipboard(text);
      if (item.isErr()) {
        set(id, { status: "cannot-read", reason: item.error });
        return;
      }
      const price = withoutSearch(item.value, league);
      set(id, price ?? item.value);
      if (!price) queue.ask(item.value);
    },
    /** Drops the items that wait for their search, which can then be clicked again. */
    dropQueue() {
      queue.dropQueue();
    },
    /** Forgets every item, for another picture. */
    clear() {
      queue.dropQueue();
      state.clicked = new Map();
    },
  };
}
