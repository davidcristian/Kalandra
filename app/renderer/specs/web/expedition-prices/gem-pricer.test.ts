import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGemPricer,
  type GemReward,
} from "@/web/expedition-prices/gem-pricer";
import type { ListingPrice } from "@/web/stash-prices/price-item";
import type { PauseReason } from "@/web/stash-prices/search-hold";
import {
  FAILED_MS,
  FRESH_MS,
  HELD_MS,
  PACE_MS,
} from "@/web/stash-prices/search-queue";

const NOVA: GemReward = { name: "Frostflame Nova", level: 20 };
const MARCH: GemReward = { name: "Eternal March", level: 20 };
const ANY_NOVA: GemReward = { name: "Frostflame Nova", level: undefined };

const priced = (value: number): ListingPrice => ({
  status: "priced",
  value,
  low: value,
  high: value,
  reliability: "low",
  source: "listings",
});

class FakeTrade {
  readonly searched: string[] = [];
  readonly logged: string[] = [];
  league: string | undefined = "Standard";
  paused: PauseReason | null = null;
  waitMs = 0;
  result: ListingPrice | PauseReason | Error = priced(0.5);
  /** While set, a search waits until `answer()`. */
  hold = false;
  answer: () => void = () => {};

  pricer = createGemPricer({
    leagueId: () => this.league,
    pause: () => this.paused,
    waitMs: () => this.waitMs,
    search: async ({ name, level }, league) => {
      this.searched.push(`${league} ${name} ${level ?? "any"}`);
      if (this.hold) {
        await new Promise<void>((resolve) => {
          this.answer = resolve;
        });
      }
      if (this.result instanceof Error) throw this.result;
      return this.result;
    },
    log: (message) => {
      this.logged.push(message);
    },
  });

  async ask(gems: GemReward[], ms = 0) {
    for (const gem of gems) this.pricer.ask(gem);
    await vi.advanceTimersByTimeAsync(ms);
  }

  statuses(...gems: GemReward[]) {
    return gems.map((gem) => this.pricer.priceOf(gem)?.status);
  }
}

let trade: FakeTrade;

beforeEach(() => {
  vi.useFakeTimers();
  trade = new FakeTrade();
});

afterEach(() => {
  trade.pricer.dropQueue();
  vi.useRealTimers();
});

describe("createGemPricer", () => {
  it("searches the gems from the top, one every 3 seconds, and each level on its own", async () => {
    await trade.ask([NOVA, MARCH, ANY_NOVA]);
    expect(trade.searched).toEqual(["Standard Frostflame Nova 20"]);
    expect(trade.pricer.priceOf(NOVA)).toMatchObject({
      status: "priced",
      value: 0.5,
    });
    expect(trade.statuses(MARCH, ANY_NOVA)).toEqual([undefined, undefined]);

    await vi.advanceTimersByTimeAsync(PACE_MS - 1);
    expect(trade.searched).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(PACE_MS + 1);
    expect(trade.searched.slice(1)).toEqual([
      "Standard Eternal March 20",
      "Standard Frostflame Nova any",
    ]);
  });

  it("never runs two searches at once, and says which gem it searches", async () => {
    trade.hold = true;
    await trade.ask([NOVA, MARCH], 5 * PACE_MS);
    await trade.ask([NOVA, MARCH], 5 * PACE_MS);

    expect(trade.searched).toHaveLength(1);
    expect(trade.statuses(NOVA, MARCH)).toEqual(["searching", undefined]);

    trade.answer();
    await vi.advanceTimersByTimeAsync(0);
    expect(trade.statuses(NOVA, MARCH)).toEqual(["priced", "searching"]);
    trade.answer();
  });

  it("keeps a price, and a gem with too few listings, for an hour and in its league", async () => {
    trade.result = { status: "too-few" };
    await trade.ask([NOVA]);
    await trade.ask([NOVA], FRESH_MS - 1);
    expect(trade.searched).toHaveLength(1);
    expect(trade.statuses(NOVA)).toEqual(["too-few"]);

    await vi.advanceTimersByTimeAsync(1);
    await trade.ask([NOVA]);
    expect(trade.searched).toHaveLength(2);

    trade.league = "Hardcore";
    expect(trade.statuses(NOVA)).toEqual([undefined]);
    await trade.ask([NOVA], PACE_MS);
    expect(trade.searched.at(-1)).toBe("Hardcore Frostflame Nova 20");
  });

  it("stops after the running search when the queue is dropped", async () => {
    trade.hold = true;
    await trade.ask([NOVA, MARCH]);
    trade.pricer.dropQueue();
    trade.answer();
    await vi.advanceTimersByTimeAsync(5 * PACE_MS);

    expect(trade.searched).toHaveLength(1);
    expect(trade.statuses(NOVA)).toEqual(["priced"]);
  });

  it("keeps a gem in the queue while a search may not go out", async () => {
    trade.paused = "price-check-open";
    await trade.ask([NOVA], 3 * HELD_MS);
    expect(trade.searched).toEqual([]);
    expect(trade.pricer.isQueued(NOVA)).toBe(true);

    trade.paused = null;
    await vi.advanceTimersByTimeAsync(HELD_MS);
    expect(trade.searched).toHaveLength(1);
    expect(trade.pricer.isQueued(NOVA)).toBe(false);
  });

  it("says when the next search goes out, and keeps to the limits of the trade site", async () => {
    const { state } = trade.pricer;
    const secondsLeft = () =>
      state.nextSearchAt && (state.nextSearchAt - Date.now()) / 1000;
    await trade.ask([NOVA, MARCH]);
    expect(secondsLeft()).toBe(PACE_MS / 1000);
    expect([NOVA, MARCH].map(trade.pricer.isNext)).toEqual([false, true]);

    trade.paused = "rate-limited";
    trade.waitMs = 40_000;
    await vi.advanceTimersByTimeAsync(PACE_MS);
    expect(secondsLeft()).toBe(40);

    trade.waitMs = 500;
    await vi.advanceTimersByTimeAsync(HELD_MS);
    trade.paused = null;
    trade.waitMs = 0;
    await vi.advanceTimersByTimeAsync(499);
    expect(trade.searched).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(trade.searched).toHaveLength(2);
    expect(secondsLeft()).toBeNull();
  });

  it("names the longer wait of the limits while it keeps its pace, and none for an unknown one", async () => {
    trade.waitMs = 20_000;
    await trade.ask([NOVA, MARCH]);
    expect(trade.pricer.state.nextSearchAt).toBe(Date.now() + 20_000);

    trade.paused = "price-check-open";
    await vi.advanceTimersByTimeAsync(PACE_MS);
    expect(trade.pricer.state.nextSearchAt).toBeNull();
  });

  it("searches a gem again whose fetch the price check held", async () => {
    trade.result = "price-check-open";
    await trade.ask([NOVA]);
    expect(trade.statuses(NOVA)).toEqual([undefined]);

    trade.result = priced(2);
    await vi.advanceTimersByTimeAsync(PACE_MS);
    expect(trade.statuses(NOVA)).toEqual(["priced"]);
  });

  it("searches nothing for a minute after a trade error, and logs it once", async () => {
    trade.result = new Error("Rate limit exceeded");
    await trade.ask([NOVA, MARCH], FAILED_MS - 1);
    expect(trade.searched).toHaveLength(1);
    expect(trade.statuses(NOVA)).toEqual(["failed"]);

    await vi.advanceTimersByTimeAsync(FAILED_MS);
    expect(trade.searched.length).toBeGreaterThan(1);
    expect(trade.logged).toEqual([
      "Pricing an Expedition gem failed: Rate limit exceeded",
    ]);
  });

  it("searches a gem again after an error only when it is asked for again", async () => {
    trade.result = new Error("no answer");
    await trade.ask([NOVA], 2 * FAILED_MS);
    expect(trade.searched).toHaveLength(1);
    expect(trade.pricer.isQueued(NOVA)).toBe(false);

    trade.result = priced(2);
    await trade.ask([NOVA]);
    expect(trade.statuses(NOVA)).toEqual(["priced"]);
  });

  it("searches nothing before a league is known", async () => {
    trade.league = undefined;
    await trade.ask([NOVA], PACE_MS);

    expect(trade.searched).toEqual([]);
  });
});
