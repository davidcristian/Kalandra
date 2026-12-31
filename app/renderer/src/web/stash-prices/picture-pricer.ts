/** Prices the items that the user clicks, from the text that the game copies. */

import { computed, shallowReactive } from "vue";
import type { ParsedItem } from "@/parser";
import { parseClipboard } from "@/parser";
import type { ListingPrice } from "./price-item";
import type { createSearchQueue } from "./search-queue";

export interface PictureSources {
  leagueId: () => string | undefined;
  /** Returns the end of the price file's first download, or null when nothing is left to wait for. */
  priceFile: () => Promise<unknown> | null;
  /** Returns the price of an item that needs no search, or undefined. */
  withoutSearch: (item: ParsedItem, league: string) => ListingPrice | undefined;
  queue: ReturnType<typeof createSearchQueue<ParsedItem>>;
}

/** Creates the pricer of the clicked items: the click copies the item, and its text gives the price. */
export function createPicturePricer({
  leagueId,
  priceFile,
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

  /** Prices an item from the price file, or searches one that is not in it. */
  function price(
    id: string,
    item: ParsedItem,
    league: string,
    isAgain: boolean,
  ) {
    const known = withoutSearch(item, league);
    set(id, known ?? item);
    if (known) return;
    if (isAgain) queue.askAgain(item);
    else queue.ask(item);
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
    /** Searches an item with a price again. Returns true for one that was never searched, which needs a copy. */
    reprice(id: string): boolean {
      const known = state.clicked.get(id);
      if (!known || "status" in known) {
        if (known?.status === "pricing") return false;
        set(id, { status: "pricing" });
        return true;
      }
      queue.askAgain(known);
      return false;
    },
    /** Prices an item from its text, with a new search for `isAgain`, or notes that the game copied none. */
    copied(id: string, text: string | null, isAgain = false) {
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
      const loading = priceFile();
      if (!loading) {
        price(id, item.value, league, isAgain);
        return;
      }
      void loading.then(() => {
        // Another picture or click can have replaced or moved it meanwhile
        for (const [now, clicked] of state.clicked) {
          if (clicked === known) price(now, item.value, league, isAgain);
        }
      }); // The wait ends without a file too
    },
    /** Forgets an item, for another click on it. */
    forget(id: string) {
      const clicked = new Map(state.clicked);
      if (clicked.delete(id)) state.clicked = clicked;
    },
    /** Gives each item the id that `newIdOf` returns for it, and forgets it for null. */
    move(newIdOf: (id: string) => string | null) {
      state.clicked = new Map(
        [...state.clicked].flatMap(([id, result]) => {
          const newId = newIdOf(id);
          return newId === null ? [] : [[newId, result] as const];
        }),
      );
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
