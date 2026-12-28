import { beforeEach, describe, expect, it, vi } from "vitest";
import { init } from "@/assets/data";
import { MagicItem, RareItem } from "@specs/Parser/items";
import { setupTests } from "@specs/vitest.setup";
import type { ParsedItem } from "@/parser";
import { createPicturePricer } from "@/web/stash-prices/picture-pricer";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import { createSearchQueue, HELD_MS } from "@/web/stash-prices/search-queue";

const PRICED: ListingPrice = {
  status: "priced",
  value: 3,
  low: 2,
  high: 4,
  reliability: "low",
  source: "listings",
};

let searched: string[];
let again: boolean[];
let answer: (price: ListingPrice | Error) => void;
let filePrice: ListingPrice | undefined;
let league: string | undefined;
let loading: Promise<void> | null;

function start() {
  const queue = createSearchQueue<ParsedItem>({
    keyOf: (item) => item.rawText,
    label: "a stash item",
    leagueId: () => league,
    pause: () => null,
    search: async (item, _league, isAgain) => {
      again.push(isAgain);
      searched.push(item.rawText);
      return await new Promise((resolve, reject) => {
        answer = (price) => {
          if (price instanceof Error) reject(price);
          else resolve(price);
        };
      });
    },
    log: () => {},
  });
  const pricer = createPicturePricer({
    leagueId: () => league,
    priceFile: () => loading,
    withoutSearch: () => filePrice,
    queue,
  });
  const click = (id: string, text: string | null) => {
    const started = pricer.startCopy(id);
    pricer.copied(id, text);
    return started;
  };
  const status = (id: string) => pricer.prices.value.get(id)?.status;
  return { ...pricer, click, status };
}

const settle = async () => {
  await vi.advanceTimersByTimeAsync(5 * HELD_MS);
};

beforeEach(async () => {
  vi.useFakeTimers();
  setupTests();
  await init("en");
  searched = [];
  again = [];
  filePrice = undefined;
  league = "Standard";
  loading = null;
});

describe("the pricer of the clicked items", () => {
  it("searches the item whose text the game copied, and gives its price", async () => {
    const { startCopy, copied, prices, status } = start();
    expect(startCopy("a")).toBe(true);
    expect(status("a")).toBe("pricing");
    expect(searched).toEqual([]);

    copied("a", RareItem.rawText);
    expect(searched).toHaveLength(1);
    answer(PRICED);
    await settle();
    expect(prices.value.get("a")).toEqual(PRICED);
  });

  it("searches one item after another, and none that the price file prices", async () => {
    const { click, status } = start();
    click("a", RareItem.rawText);
    click("b", MagicItem.rawText);
    filePrice = PRICED;
    click("c", MagicItem.rawText);

    expect([status("a"), status("b"), status("c")]).toEqual([
      "pricing",
      "queued",
      "priced",
    ]);
    expect(searched).toHaveLength(1);
    answer({ status: "too-few" });
    await settle();
    expect([status("a"), status("b")]).toEqual(["too-few", "pricing"]);
  });

  it("waits for the price file before it searches, and forgets an item of another picture", async () => {
    const { click, clear, status } = start();
    let loaded = () => {};
    loading = new Promise((resolve) => (loaded = resolve));
    click("a", MagicItem.rawText);
    click("b", RareItem.rawText);
    await settle();
    expect([status("a"), status("b")]).toEqual(["pricing", "pricing"]);
    expect(searched).toEqual([]);

    clear();
    click("a", MagicItem.rawText);
    filePrice = PRICED;
    loaded();
    await settle();
    expect([status("a"), status("b")]).toEqual(["priced", undefined]);
    expect(searched).toEqual([]);
  });

  it("copies an item again only after a failure", async () => {
    const { click, status } = start();
    expect(click("a", null)).toBe(true);
    expect(status("a")).toBe("failed");

    expect(click("a", RareItem.rawText)).toBe(true);
    expect(click("a", RareItem.rawText)).toBe(false);
    answer(new Error("no answer"));
    await settle();
    expect(status("a")).toBe("failed");
    expect(click("a", RareItem.rawText)).toBe(true);
    expect(status("a")).toBe("queued");
  });

  it("searches an item with a price again without the answers from before, and keeps its price of an hour otherwise", async () => {
    const { click, reprice, prices, status } = start();
    click("a", RareItem.rawText);
    expect(reprice("a")).toBe(false);
    answer(PRICED);
    await settle();
    click("b", RareItem.rawText);
    expect(searched).toHaveLength(1);

    expect(reprice("a")).toBe(false);
    await settle();
    expect(again).toEqual([false, true]);
    expect(status("a")).toBe("pricing");
    answer({ ...PRICED, value: 5 });
    await settle();
    expect(prices.value.get("a")).toMatchObject({ value: 5 });
    expect(again).toHaveLength(2);
  });

  it("copies an item again that the price file priced, and one that was not clicked", () => {
    const { click, reprice, status } = start();
    filePrice = PRICED;
    click("a", MagicItem.rawText);
    expect(reprice("a")).toBe(true);
    expect(status("a")).toBe("pricing");
    expect(reprice("a")).toBe(false);
    expect(reprice("b")).toBe(true);
    expect(status("b")).toBe("pricing");
  });

  it("gives no price to a text that is no item, or without a league", () => {
    const { click, status } = start();
    click("a", "no item");
    expect(status("a")).toBe("cannot-read");
    league = undefined;
    click("b", RareItem.rawText);
    expect(status("b")).toBe("failed");
  });

  it("offers the items again that waited when the mode ended, and forgets all with a new picture", async () => {
    const { click, status, dropQueue, clear, copied, prices } = start();
    click("a", RareItem.rawText);
    click("b", MagicItem.rawText);
    dropQueue();
    expect(status("b")).toBeUndefined();
    answer(PRICED);
    await settle();
    expect(status("a")).toBe("priced");
    expect(searched).toHaveLength(1);

    clear();
    copied("a", RareItem.rawText);
    expect(prices.value.size).toBe(0);
  });
});
