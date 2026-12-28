import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MagicItem, RareItem } from "@specs/Parser/items";
import { copyOf, SAVED } from "@specs/web/stash-prices/fake-trade-site";
import { ACCOUNT } from "./fake-site.ts";
import { FakeBrowser, LEAGUE, type Page } from "./support.ts";

const MINUTE = 60_000;
const CHAOS = `Item Class: Stackable Currency
Rarity: Currency
Chaos Orb
--------
Stack Size: 7/20`;

let browser: FakeBrowser;
let open: () => Page;
let warnings: string[];

/** Offers the item for these prices in Exalted Orbs, each from another seller. */
function offer(...amounts: number[]): void {
  browser.site.offers.offers = amounts.map((amount, index) => {
    const copy = copyOf(SAVED[0], `offer-${index}`, "Shop");
    copy.listing.account = { name: `Seller${index}#0001`, online: null };
    copy.listing.price = { type: "~b/o", amount, currency: "exalted" };
    return copy;
  });
}
const searches = () => browser.site.offers.searches.length;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 28, 12) });
  warnings = [];
  vi.spyOn(console, "warn").mockImplementation((...parts) => {
    warnings.push(parts.map(String).join(" "));
  });
  browser = new FakeBrowser();
  offer(400, 480, 560);
  open = await browser.start();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a clicked item", () => {
  it("gets its price from one search, as in the app", async () => {
    const page = open();
    const { price, rates } = await page.answer(
      page.price(RareItem.rawText),
      "price",
    );
    expect(searches()).toBe(1);
    expect(browser.site.offers.searches[0].url).toBe(
      `www.pathofexile.com/api/trade2/search/${LEAGUE}`,
    );
    expect(price).toMatchObject({ kind: "estimate", reliability: "low" });
    if (price.kind !== "estimate") throw new Error("There is no estimate");
    const { value, low, high, at } = price;
    expect(Date.now() - at).toBeLessThan(1000);
    expect([low, value, high].map((each) => each * (rates.exalted ?? 0)))
      // The price file's Exalted Orb is rounded, so the amounts are close to those of the sellers
      .toEqual([400, 480, 480].map((amount) => expect.closeTo(amount, 0)));
  });

  it("needs no search when the price file has its price", async () => {
    const page = open();
    const { price, rates } = await page.answer(page.price(CHAOS), "price");
    expect(searches()).toBe(0);
    expect(price).toMatchObject({ kind: "estimate" });
    expect(price).not.toHaveProperty("reliability");
    if (price.kind !== "estimate") throw new Error("There is no estimate");
    expect(price.value * (rates.chaos ?? 0)).toBeCloseTo(7);
  });

  it("has no price with too few sellers, or when it cannot be read", async () => {
    offer(400);
    const page = open();
    const few = await page.answer(page.price(RareItem.rawText), "price");
    expect(few.price).toEqual({ kind: "too-few", at: expect.any(Number) });
    const wrong = await page.answer(page.price("no item"), "price");
    expect(wrong.price).toEqual({ kind: "unreadable" });
    expect(searches()).toBe(1);
  });

  it("is searched again only when the page asks for it", async () => {
    const page = open();
    // The app's code forgets its first answers once it reads the currency of the price file
    await page.answer(page.price(MagicItem.rawText), "price");
    await page.answer(page.price(RareItem.rawText), "price");
    await page.answer(page.price(RareItem.rawText), "price");
    expect(searches()).toBe(2);
    await page.answer(page.price(RareItem.rawText, true), "price");
    expect(searches()).toBe(3);
  });

  it("sends the sign-in to the trade site, and nothing to the price files", async () => {
    const page = open();
    await page.answer(page.price(RareItem.rawText), "price");
    expect(browser.requests.map(({ url }) => new URL(url).pathname)).toEqual([
      "/prices/standard.json",
      `/api/trade2/search/${LEAGUE}`,
      "/api/trade2/fetch/offer-0,offer-1,offer-2",
    ]);
    for (const { url, init } of browser.requests) {
      const credentials = url.includes("/prices/") ? "omit" : "include";
      expect(init).toMatchObject({ credentials, redirect: "error" });
    }
  });
});

describe("the trade site's limits", () => {
  it("leave 3 seconds between two searches, and the page hears until when", async () => {
    const page = open();
    await page.answer(page.price(RareItem.rawText), "price");
    const started = Date.now();
    const second = page.price(MagicItem.rawText);
    await page.answer(second, "price");
    const [wait, ...later] = page.to(second);
    expect(wait).toMatchObject({ answer: "waits" });
    const { until } = wait as { until: number };
    expect(until - started).toBeGreaterThan(2000);
    expect(until - started).toBeLessThanOrEqual(3000);
    expect(later.map(({ answer }) => answer)).toEqual(["price"]);
    expect(Date.now()).toBeGreaterThanOrEqual(until);
    expect(searches()).toBe(2);
  });

  it("are kept while the browser has stopped the extension", async () => {
    // 25 of the 30 searches in 5 minutes are used, and 5 stay free for the user's own price checks
    browser.site.headers = {
      "x-rate-limit-ip-state": "1:10:0,1:60:0,25:300:0,25:21600:0",
    };
    const page = open();
    await page.answer(page.price(RareItem.rawText), "price");
    page.close();
    vi.setSystemTime(Date.now() + MINUTE);
    open = await browser.start();
    const later = open();
    const id = later.price(MagicItem.rawText);
    await vi.advanceTimersByTimeAsync(1000);
    expect(searches()).toBe(1);
    const until = later.to(id)[0] as { until?: number };
    expect((until.until ?? 0) - Date.now()).toBeGreaterThan(3 * MINUTE);
    await later.answer(id, "price");
    expect(searches()).toBe(2);
  });

  it("are waited out after a short block", async () => {
    browser.site.failure = new Response("{}", {
      status: 429,
      headers: { "retry-after": "60" },
    });
    const page = open();
    const { reason } = await page.answer(
      page.price(RareItem.rawText),
      "failed",
    );
    expect(reason).toBe("blocked");
    browser.site.failure = null;
    const blockedAt = Date.now();
    const id = page.price(RareItem.rawText);
    await page.answer(id, "price");
    expect(page.to(id)[0]).toMatchObject({ answer: "waits" });
    expect(Date.now() - blockedAt).toBeGreaterThan(58_000);
  });

  it("say until when the site blocks searches", async () => {
    browser.site.failure = new Response('{"error":{"code":3,"message":"no"}}', {
      status: 429,
      headers: { "retry-after": "1800" },
    });
    const page = open();
    const first = await page.answer(page.price(RareItem.rawText), "failed");
    expect(first.reason).toBe("blocked");
    expect(first.until).toBeCloseTo(Date.now() + 30 * MINUTE, -4);
    browser.site.failure = null;
    const second = await page.answer(page.price(RareItem.rawText), "failed");
    expect(second).toMatchObject({ reason: "blocked", until: first.until });
    expect(browser.requests.filter(({ url }) => url.includes("search")))
      // The second click sends nothing, since a request during a block can make it longer
      .toHaveLength(1);
  });
});

describe("an answer without data", () => {
  it.each([
    ["web-page", new Response("<html>One moment</html>", { status: 403 })],
    [
      "trade-site",
      Response.json({ error: { message: "Unknown league" } }, { status: 400 }),
    ],
  ])("is a failure: %s", async (reason, response) => {
    browser.site.failure = response;
    const page = open();
    const answer = await page.answer(page.price(RareItem.rawText), "failed");
    expect(answer).toMatchObject({ reason, until: null });
    browser.site.failure = null;
    await page.answer(page.price(RareItem.rawText), "price");
  });

  it("is a failure when the network is off", async () => {
    browser.site.answer = async () => {
      throw new TypeError("Failed");
    };
    const page = open();
    const answer = await page.answer(page.price(RareItem.rawText), "failed");
    expect(answer.reason).toBe("trade-site");
  });

  it("of the price file ends the question before a search, and the next one tries it again", async () => {
    const { priceFile } = browser;
    browser.priceFile = () => new Response("off", { status: 503 });
    const page = open();
    const answer = await page.answer(page.price(CHAOS), "failed");
    expect(answer.reason).toBe("price-file");
    browser.priceFile = priceFile;
    await page.answer(page.price(CHAOS), "price");
    expect(searches()).toBe(0);
  });

  it("of another league's price file is tried again too", async () => {
    const page = open();
    await page.answer(page.price(CHAOS), "price");
    const other = { ask: "price", text: CHAOS, again: false, league: "New" };
    const failed = await page.answer(page.send(other), "failed");
    expect(failed.reason).toBe("price-file");
    const { priceFile } = browser;
    browser.priceFile = () => priceFile("standard.json");
    await page.answer(page.send(other), "price");
  });
});

describe("the queue", () => {
  it("answers one message at a time, also for two pages", async () => {
    const [first, second] = [open(), open()];
    const ids = [
      first.price(RareItem.rawText),
      second.price(MagicItem.rawText),
    ];
    await first.answer(ids[0], "price");
    expect(searches()).toBe(1);
    await second.answer(ids[1], "price");
    expect(searches()).toBe(2);
  });

  it("tells a page that waits for another one that it still works", async () => {
    const [first, second] = [open(), open()];
    const id = first.price(RareItem.rawText);
    const waiting = second.price(MagicItem.rawText);
    const alive = async () => {
      second.send({ ask: "alive" });
      await vi.advanceTimersByTimeAsync(0);
      return second.to(waiting).map(({ answer }) => answer);
    };
    expect(await alive()).toEqual(["works"]);
    await first.answer(id, "price");
    await second.answer(waiting, "price");
    expect(await alive()).toEqual(["works", "waits", "price"]);
  });

  it.each(["stop", "close"] as const)(
    "drops what waits when the page does: %s",
    async (how) => {
      const page = open();
      await page.answer(page.price(CHAOS), "price");
      const id = page.price(RareItem.rawText);
      const waiting = page.price(MagicItem.rawText);
      await vi.advanceTimersByTimeAsync(50);
      if (how === "close") page.close();
      else page.send({ ask: "stop" });
      await vi.advanceTimersByTimeAsync(MINUTE);
      expect(page.to(id).concat(page.to(waiting))).toEqual([]);
      expect(searches()).toBeLessThanOrEqual(1);
      expect(warnings.filter((text) => text.includes("Cannot answer"))).toEqual(
        [],
      );
      const other = open();
      await other.answer(other.price(RareItem.rawText), "price");
    },
  );

  it("ends a wait for the limits when the page stops", async () => {
    const page = open();
    await page.answer(page.price(RareItem.rawText), "price");
    page.price(MagicItem.rawText);
    await vi.advanceTimersByTimeAsync(100);
    page.send({ ask: "stop" });
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(searches()).toBe(1);
    await page.answer(page.price(MagicItem.rawText), "price");
  });

  it("ignores a message with a wrong field", async () => {
    const page = open();
    for (const wrong of [
      { ask: "price", text: 5, again: false },
      { ask: "price", text: "x", again: false, league: "../../account" },
      { ask: "find", from: 5 },
      { ask: "find", from: null, account: "" },
      { ask: "details", query: "q", ids: [] },
      { ask: "details", query: "q", ids: "ab" },
      { ask: "details", query: "q", ids: ["../search"] },
      { ask: "details", query: "q&x=1", ids: ["ab"] },
      { ask: "details", query: "q", ids: Array.from({ length: 11 }, String) },
      { ask: "alive" },
    ]) {
      page.send(wrong);
    }
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(page.replies).toEqual([]);
    expect(browser.requests).toEqual([]);
    expect(ACCOUNT).toContain("#");
  });
});
