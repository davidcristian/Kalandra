import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyOf, SAVED } from "@specs/web/stash-prices/fake-trade-site";
import { type Answer, LONGEST_NEXT } from "../src/messages.ts";
import { newPlan } from "../src/searches.ts";
import { listingOf } from "./fake-site.ts";
import { FakeBrowser, type Page } from "./support.ts";

type Found = Extract<Answer, { answer: "found" }>;

let browser: FakeBrowser;
let page: Page;

/** Searches until nothing is left, and returns the answer to each click. */
async function answersOfAll(): Promise<Found[]> {
  const answers: Found[] = [];
  let next: string | null = null;
  do {
    const found: Found = await page.answer(page.find(next), "found");
    answers.push(found);
    next = found.next;
    if (answers.length > 200) throw new Error("The search does not end");
  } while (next !== null);
  return answers;
}

/** Searches until nothing is left, and returns the IDs that each click found. */
const findAll = async () => (await answersOfAll()).map(({ ids }) => ids);

/** Finds the listings with one search, and loads the details of the first ones. */
async function loadSome() {
  const { query, ids } = await page.answer(page.find(), "found");
  return await page.answer(page.details(query, ids.slice(0, 10)), "listings");
}
const some = (count: number, from: number, item: Record<string, unknown>) =>
  Array.from({ length: count }, (_, index) => listingOf(from + index, item));
const helmets = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    listingOf(index, { category: "armour.helmet", ilvl: (index % 80) + 1 }),
  );

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 28, 12) });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  browser = new FakeBrowser();
  page = (await browser.start())();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a click on find", () => {
  it("sends one search and nothing else, and returns the IDs", async () => {
    browser.site.listings = helmets(23);
    const found = await page.answer(page.find(), "found");
    expect(found).toMatchObject({
      query: "account-query",
      total: 23,
      next: null,
    });
    expect(found.ids).toEqual(browser.site.listings.map(({ id }) => id));
    expect(browser.site.searches).toHaveLength(1);
    expect(browser.site.fetched).toEqual([]);
  });

  it("asks for the listings with and without a price of the player", async () => {
    await page.answer(page.find(), "found");
    const [{ init }] = browser.requests.filter(({ url }) =>
      url.includes("search"),
    );
    expect(JSON.parse(init?.body as string)).toEqual({
      query: {
        status: { option: "any" },
        filters: {
          trade_filters: {
            filters: {
              account: { input: "Sample#1234" },
              sale_type: { option: "any" },
            },
          },
        },
      },
      sort: { indexed: "desc" },
    });
  });

  it("finds nothing for an account without listings", async () => {
    const found = await page.answer(page.find(), "found");
    expect(found).toMatchObject({ ids: [], total: 0, next: null });
  });

  it("finds the older ones with one more search, and none twice", async () => {
    browser.site.listings = helmets(80);
    const clicks = await findAll();
    expect(clicks.map((ids) => ids.length)).toEqual([50, 30]);
    expect(browser.site.searches.map(({ oldestFirst }) => oldestFirst)).toEqual(
      [false, true],
    );
  });

  it("reaches every listing of a large account, with few searches", async () => {
    browser.site.leftOut = 60;
    browser.site.listings = [
      ...some(90, 0, { category: "map.tablet", ilvl: 80, rarity: "rare" }),
      ...some(90, 100, { category: "map.barya", ilvl: 80, rarity: "normal" }),
      ...some(80, 200, { category: "map.waystone", ilvl: 81, rarity: "rare" }),
      ...helmets(150).map((listing, index) =>
        listingOf(300 + index, listing.item),
      ),
      ...Array.from({ length: 110 }, (_, index) =>
        listingOf(500 + index, {
          category: "currency",
          ilvl: 0,
          stackSize: (index % 20) + 1,
        }),
      ),
      ...some(5, 700, { category: "gem.supportgem", ilvl: 0 }),
    ];
    const clicks = await findAll();
    const ids = clicks.flat();
    expect(new Set(ids).size).toBe(525);
    expect(ids).toHaveLength(525);
    expect(browser.site.searches).toHaveLength(clicks.length);
    expect(clicks.length).toBeLessThanOrEqual(26);
  });

  it("says that there are more until every group is counted, and then how many", async () => {
    browser.site.leftOut = 60;
    browser.site.listings = [
      ...Array.from({ length: 110 }, (_, index) =>
        listingOf(index, {
          category: "currency",
          ilvl: 0,
          stackSize: (index % 9) + 1,
        }),
      ),
      ...some(20, 200, { category: "gem.supportgem", ilvl: 0 }),
      ...helmets(170).map((listing, index) =>
        listingOf(300 + index, listing.item),
      ),
    ];
    const answers = await answersOfAll();
    const counts = answers.map(({ total, atLeast }) => [total, atLeast]);
    // The first search counted only a part, and the next three count the items, the currency and the gems
    expect(counts.slice(0, 5)).toEqual([
      [240, true],
      [170, true],
      [280, true],
      [300, undefined],
      [300, undefined],
    ]);
    let found = 0;
    for (const { ids, next, total, atLeast } of answers) {
      found += ids.length;
      const saysAll = found === total && !atLeast;
      expect(saysAll).toBe(next === null);
    }
    expect(found).toBe(300);
  });

  it("finds some currency and gems before the rest of the items", async () => {
    browser.site.leftOut = 60;
    const gems = some(20, 200, { category: "gem.supportgem", ilvl: 0 });
    const currency = some(30, 300, { category: "currency", ilvl: 0 });
    browser.site.listings = [...helmets(150), ...gems, ...currency];
    const early = (await findAll()).slice(0, 4).flat();
    for (const { id } of [...gems, ...currency]) expect(early).toContain(id);
  });

  it("counts the parts of a category that the trade site counts only in part", async () => {
    browser.site.leftOut = 20;
    browser.site.leavesOutOf = "currency";
    browser.site.listings = Array.from({ length: 90 }, (_, index) =>
      listingOf(index, { category: "currency", ilvl: 0, stackSize: index + 1 }),
    );
    const answers = await answersOfAll();
    expect(answers.flatMap(({ ids }) => ids)).toHaveLength(90);
    const counts = answers.map(({ total, atLeast }) => [total, atLeast]);
    // The stack sizes 1 to 4 and 5 to 90 are counted one after the other
    expect(counts.slice(-3)).toEqual([
      [54, true],
      [90, undefined],
      [90, undefined],
    ]);
  });

  it("ends once it found as many as were counted, whatever is left of the plan", async () => {
    browser.site.leftOut = 50;
    browser.site.listings = helmets(100);
    // The first two searches found all, so the oldest of them need no search. The other two count currency and gems
    expect((await findAll()).map((ids) => ids.length)).toEqual([50, 50, 0, 0]);
  });

  it("splits many listings of one level by their category first", async () => {
    browser.site.listings = [
      "waystone",
      "tablet",
      "barya",
      "ultimatum",
    ].flatMap((kind, index) =>
      some(90, index * 100, { category: `map.${kind}`, ilvl: 80 }),
    );
    const clicks = await findAll();
    expect(new Set(clicks.flat()).size).toBe(360);
    expect(clicks.length).toBeLessThanOrEqual(11);
  });

  it("names the number of all listings after each search", async () => {
    browser.site.listings = helmets(130);
    let { next, total }: Found = await page.answer(page.find(), "found");
    while (next !== null) {
      expect(total).toBe(130);
      ({ next, total } = await page.answer(page.find(next), "found"));
    }
    expect(total).toBe(130);
    expect(browser.site.searches.length).toBeGreaterThan(3);
  });

  it("tells apart the items of one level and one kind by their rarity", async () => {
    browser.site.listings = [
      ...some(90, 0, { category: "jewel", ilvl: 80, rarity: "rare" }),
      ...some(90, 100, { category: "jewel", ilvl: 80, rarity: "magic" }),
      ...some(90, 200, { category: "jewel", ilvl: 80, rarity: "unique" }),
    ];
    expect(new Set((await findAll()).flat()).size).toBe(270);
  });

  it("goes on after the first search when the trade site left out newer listings", async () => {
    browser.site.leftOut = 20;
    browser.site.listings = helmets(60);
    const clicks = await findAll();
    expect(clicks[0]).toHaveLength(40);
    // The oldest end of such an answer has the same gap, so the next search is a smaller group
    expect(browser.site.searches[1]).toMatchObject({ levels: { min: 1 } });
    expect(new Set(clicks.flat()).size).toBe(60);
  });

  it("splits the last group without a search when its size is known", async () => {
    const [rare, magic] = ["rare", "magic"].map((rarity) => ({
      category: "armour.helmet",
      ilvl: 82,
      rarity,
    }));
    browser.site.listings = [
      ...some(20, 0, { ...rare, ilvl: 10 }),
      ...some(65, 100, rare),
      ...some(65, 200, magic),
    ];
    expect(new Set((await findAll()).flat()).size).toBe(150);
    const levels = browser.site.searches.map(({ levels: range }) => range?.min);
    expect(levels.slice(0, 4)).toEqual([undefined, 1, 1, 79]);
    // Nothing asks for the levels 81 to 100, since 130 listings were left for them
    expect(levels[4]).toBe(81);
    expect(browser.site.searches[4].levels?.max).toBe(81);
  });

  it("splits many gems by their kind", async () => {
    browser.site.listings = [
      ...some(80, 0, { category: "gem.activegem", ilvl: 0 }),
      ...some(60, 100, { category: "gem.supportgem", ilvl: 0 }),
    ];
    expect(new Set((await findAll()).flat()).size).toBe(140);
  });

  it("sends no search for the rest of a split that has nothing left", async () => {
    browser.site.listings = helmets(130);
    await findAll();
    const categories = browser.site.searches.map(({ category }) => category);
    expect(categories.filter(Boolean)).toEqual([]);
  });

  it("splits a group when both of its ends return the same listings", async () => {
    browser.site.listings = helmets(80);
    browser.site.isTied = true;
    expect(new Set((await findAll()).flat()).size).toBe(80);
  });

  it("goes on with a plan that has the highest numbers", async () => {
    browser.site.listings = helmets(3);
    const plan = {
      steps: [
        {
          group: { levels: [1, 100] },
          rest: {
            groups: [{ category: "currency", stacks: [1, 5000] }],
            left: 1_000_000,
          },
        },
      ],
      seen: browser.site.listings.map(({ id }) => id.slice(0, 12)),
      counted: 1_000_000,
      uncounted: 1_000_000,
    };
    const from = JSON.stringify(plan);
    const { ids, total, next } = await page.answer(page.find(from), "found");
    expect({ ids, total }).toEqual({ ids: [], total: 1_000_003 });
    expect(browser.site.searches).toMatchObject([
      { levels: { min: 1, max: 100 } },
    ]);
    // The currency is too much for one group, and is split without a search
    const parts = JSON.parse(next ?? "") as {
      steps: [{ group: object; rest: { groups: object[] } }];
    };
    const [{ group, rest }] = parts.steps;
    expect(group).toEqual({ category: "currency", stacks: [1, 1] });
    expect(rest.groups.at(-1)).toEqual({
      category: "currency",
      stacks: [101, 5000],
    });
  });

  /** Returns a plan of up to `length` characters, with as many found listings as it has room for. */
  function planOf(length: number): string {
    // With a second group to count, the search goes on after this one
    const empty = { ...newPlan(), uncounted: 2 };
    const left = length - JSON.stringify(empty).length;
    // An ID has 12 characters, two quotes and a comma, which the last one lacks
    const seen = Array.from({ length: Math.floor((left + 1) / 15) }, (_, id) =>
      String(id).padStart(12, "x"),
    );
    return JSON.stringify({ ...empty, seen });
  }

  it("goes on with a plan of 66,000 listings", async () => {
    browser.site.listings = helmets(130);
    const from = planOf(66_000 * 15);
    const { ids, total, next } = await page.answer(page.find(from), "found");
    expect(ids).toHaveLength(50);
    expect(total).toBeGreaterThan(66_000);
    expect(next?.length).toBeGreaterThan(from.length);
    await page.answer(page.find(next), "found");
  });

  it("fails when the next plan would be too long for the page", async () => {
    browser.site.listings = helmets(130);
    const from = planOf(LONGEST_NEXT);
    expect(from.length).toBeGreaterThan(LONGEST_NEXT - 15);
    const failed = await page.answer(page.find(from), "failed");
    expect(failed).toMatchObject({ reason: "trade-site", until: null });
    expect(browser.site.searches).toHaveLength(1);
    await page.answer(page.find(), "found");
  });

  it("gets no answer and no search with a wrong plan", async () => {
    browser.site.listings = helmets(3);
    const step = (more: object, counts: object = {}) =>
      JSON.stringify({
        seen: [],
        counted: 0,
        uncounted: 1,
        ...counts,
        steps: [{ group: {}, ...more }],
      });
    await page.answer(page.find(step({})), "found");
    const wrong = [
      "no JSON",
      "{}",
      '{"counted":0,"uncounted":1,"steps":[]}',
      '{"counted":0,"uncounted":1,"steps":[5]}',
      step({}, { counted: null }),
      step({}, { counted: 1_000_001 }),
      step({}, { uncounted: -1 }),
      step({}, { uncounted: 1_000_001 }),
      step({ group: { category: "account" } }),
      step({ group: { rarity: "any" } }),
      step({ group: { levels: [9, 1] } }),
      step({ group: { levels: [0, 9] } }),
      step({ group: { levels: [1, 101] } }),
      step({ group: { stacks: [1, 5001] } }),
      step({ rest: 5 }),
      step({ rest: { groups: [], left: "all" } }),
      step({ rest: { groups: [], left: 1_000_001 } }),
      step({ rest: { groups: [{ stacks: [1] }], left: null } }),
    ].map((from) => ({ from, id: page.find(from) }));
    await vi.advanceTimersByTimeAsync(120_000);
    const answered = wrong.filter(({ id }) => page.to(id).length > 0);
    expect(answered.map(({ from }) => from)).toEqual([]);
    expect(browser.site.searches).toHaveLength(1);
  });

  it("fails when the trade site counts more listings than an account has", async () => {
    const answer = (total: number) =>
      Response.json({ id: "account-query", result: [], total });
    browser.site.failure = answer(1_000_001);
    const { reason } = await page.answer(page.find(), "failed");
    expect(reason).toBe("trade-site");
    browser.site.failure = answer(1_000_000);
    const { total } = await page.answer(page.find(), "found");
    expect(total).toBe(1_000_000);
  });
});

describe("a click on details", () => {
  it("sends one request for the listings that it names", async () => {
    browser.site.listings = helmets(23);
    const { query, ids } = await page.answer(page.find(), "found");
    const wanted = ids.slice(10, 20);
    const answer = await page.answer(page.details(query, wanted), "listings");
    expect(answer.listings.map(({ item }) => item.id)).toEqual(wanted);
    expect(answer.rates.exalted).toBeGreaterThan(1);
    expect(browser.site.fetched).toEqual([wanted]);
    expect(browser.site.searches).toHaveLength(1);
    expect(browser.requests.at(-1)?.url).toBe(
      `https://www.pathofexile.com/api/trade2/fetch/${wanted.join(",")}?query=account-query`,
    );
  });
});

describe("a loaded listing", () => {
  const only = async () => {
    const answer = await loadSome();
    expect(answer.listings).toHaveLength(1);
    return answer.listings[0];
  };

  it("has its place, its stats, the player's price and its text", async () => {
    const saved = copyOf(SAVED[0], "ab12", "Dump");
    Object.assign(saved.listing, {
      stash: { name: "Dump", x: 11, y: 3 },
      price: { type: "~b/o", amount: 5, currency: "divine" },
    });
    browser.site.listings = [saved];
    const { tab, item } = await only();
    expect(tab).toBe("Dump");
    expect(item).toMatchObject({
      id: "ab12",
      x: 11,
      y: 3,
      w: saved.item.w,
      h: saved.item.h,
      level: saved.item.ilvl,
      own: { amount: 5, currency: "divine" },
      name: saved.item.name || saved.item.typeLine,
    });
    expect(item.icon).toBe(saved.item.icon);
    expect(item.stats.length).toBeGreaterThan(0);
    expect(item.stats.join()).not.toMatch(/[[\]|{}]/);
    expect(item.text).toContain(`Item Class: `);
    expect(item).not.toHaveProperty("price");
  });

  it("has a price at once when the price file has one, for the whole stack", async () => {
    browser.site.listings = [
      listingOf(1, {
        name: "",
        typeLine: "Chaos Orb",
        baseType: "Chaos Orb",
        rarity: undefined,
        frameType: 5,
        ilvl: 0,
        stackSize: 7,
        properties: [
          { name: "Stackable Currency", values: [], displayMode: 0 },
          {
            name: "[StackSize|Stack Size]",
            values: [["7/20", 0]],
            displayMode: 0,
            type: 32,
          },
        ],
        explicitMods: ["Removes a random modifier"],
        extended: undefined,
        requirements: undefined,
      }),
    ];
    const answer = await loadSome();
    const [{ item }] = answer.listings;
    expect(item).toMatchObject({ name: "Chaos Orb", count: 7 });
    expect(item).not.toHaveProperty("base");
    expect(item).not.toHaveProperty("level");
    if (item.price?.kind !== "estimate") throw new Error("There is no price");
    expect(item.price.value * (answer.rates.chaos ?? 0)).toBeCloseTo(7);
    expect(browser.site.offers.searches).toHaveLength(0);
  });

  it("is marked when Kalandra cannot read it", async () => {
    const logbook = SAVED.find(
      ({ item }) => item.baseType === "Expedition Logbook",
    );
    browser.site.listings = [listingOf(1, {}, logbook)];
    const { item } = await only();
    expect(item).toMatchObject({ text: "", price: { kind: "unreadable" } });
  });

  it("has no picture from another address, since the website drops such an item", async () => {
    browser.site.listings = [
      listingOf(1, { icon: "https://pictures.example/a.png" }),
    ];
    expect((await only()).item).not.toHaveProperty("icon");
  });

  it("is left out when it was sold or lacks its place", async () => {
    const [sold, placeless, good] = [listingOf(1), listingOf(2), listingOf(3)];
    Object.assign(sold, { gone: true });
    Object.assign(placeless.listing, { stash: null });
    browser.site.listings = [sold, placeless, good];
    expect((await only()).item.id).toBe(good.id);
  });
});

describe("the trade site's limits", () => {
  it("make the next details wait, and the page hears until when", async () => {
    browser.site.listings = helmets(50);
    browser.site.headers = {
      "x-rate-limit-rules": "Ip",
      "x-rate-limit-ip": "2:30:60",
      "x-rate-limit-ip-state": "1:30:0",
    };
    const { query, ids } = await page.answer(page.find(), "found");
    const started = Date.now();
    const asked = [0, 10, 20].map((start) =>
      page.details(query, ids.slice(start, start + 10)),
    );
    const last = await page.answer(asked[2], "listings");
    expect(last.listings).toHaveLength(10);
    expect(Date.now() - started).toBeGreaterThan(29_000);
    expect(page.to(asked[2])[0].answer).toBe("waits");
  });

  describe("of 2026-10-28 for fetches", () => {
    /** Finds 10 listings, and returns the click that loads their details. */
    async function detailsClick(): Promise<() => number> {
      browser.site.listings = helmets(10);
      browser.site.headers = {
        "x-rate-limit-rules": "Ip",
        "x-rate-limit-ip": "12:4:60,16:12:60,100:300:300,1000:10800:1800",
        "x-rate-limit-ip-state": "1:4:0,1:12:0,1:300:0,1:10800:0",
      };
      const { query, ids } = await page.answer(page.find(), "found");
      return () => page.details(query, ids);
    }

    it("leave 5 free in each window for the user's own price checks", async () => {
      const click = await detailsClick();
      for (let count = 0; count < 120; count++) click();
      const fetchedAfter = async (seconds: number) => {
        await vi.advanceTimersByTimeAsync(seconds * 1000);
        return browser.site.fetched.length;
      };
      // Kalandra adds 2 seconds to each window
      expect(await fetchedAfter(5)).toBe(12 - 5);
      expect(await fetchedAfter(8)).toBe(16 - 5);
      expect(await fetchedAfter(280)).toBe(100 - 5);
      expect(await fetchedAfter(120)).toBe(120);
    });

    it("let the details of 710 listings load without a wait, with a click every 1.5 seconds", async () => {
      const click = await detailsClick();
      const asked: number[] = [];
      for (let count = 0; count < 71; count++) {
        asked.push(click());
        await vi.advanceTimersByTimeAsync(1500);
      }
      expect(
        asked.map((id) => page.to(id).map(({ answer }) => answer)),
      ).toEqual(asked.map(() => ["listings"]));
    });
  });
});
