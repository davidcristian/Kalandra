import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { paceWait } from "@/web/appraiser/search-pace";
import { appraiserDefault } from "@/web/appraiser/widget";
import { RateLimiter } from "@/web/price-check/trade/RateLimiter";
import { tradeLimits } from "@/web/price-check/trade/trade-route";

const MINUTE = 60_000;
const NEVER = Number.NEGATIVE_INFINITY;

const pace = (searchPace: number) => ({ ...appraiserDefault(), searchPace });

/** Sets what the trade site allows in 5 minutes, beside its other windows. The app adds up to 10 seconds to each. */
function allow(searches: number, extra = 0): RateLimiter {
  const limiter = new RateLimiter(searches, 300 + extra);
  tradeLimits("SEARCH")
    .add(new RateLimiter(15, 60 + extra))
    .add(limiter);
  tradeLimits("SEARCH").add(new RateLimiter(600, 3 * 60 * 60 + extra));
  return limiter;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  tradeLimits("SEARCH").clear();
  vi.useRealTimers();
});

it.each([
  ["with a sign-in", 60, 40, 7500],
  ["without a sign-in, where the user keeps 10 of 30", 30, 40, 15_000],
  ["at the highest setting, where the user keeps 10 of 60", 60, 60, 6000],
  ["at a low setting", 60, 5, MINUTE],
  ["where the site allows next to nothing", 8, 40, 5 * MINUTE],
])("spreads the searches evenly %s", (_, allowed, setting, wait) => {
  allow(allowed);
  expect(paceWait(pace(setting), Date.now())).toBe(wait);
  expect(paceWait(pace(setting), Date.now() - wait)).toBe(0);
  expect(paceWait(pace(setting), NEVER)).toBeLessThanOrEqual(0);
});

it("finds the 5 minutes also with the seconds that the app adds, and takes the lower of two limits", () => {
  allow(60, 0.5);
  expect(paceWait(pace(40), Date.now())).toBe(7500);
  allow(35, 10);
  expect(paceWait(pace(40), Date.now())).toBe(12_000);
});

it("is as slow as without a sign-in before the site says what it allows", () => {
  expect(paceWait(pace(40), Date.now())).toBe(15_000);
});

it("counts the user's own searches, and waits until one of them is 5 minutes old", async () => {
  const limiter = allow(60);
  for (let search = 0; search < 39; search += 1) await limiter.wait();
  expect(paceWait(pace(40), NEVER)).toBeLessThanOrEqual(0);

  await vi.advanceTimersByTimeAsync(MINUTE);
  await limiter.wait();
  expect(paceWait(pace(40), NEVER)).toBe(4 * MINUTE);
  await vi.advanceTimersByTimeAsync(4 * MINUTE);
  expect(paceWait(pace(40), NEVER)).toBeLessThanOrEqual(0);
});

it("waits for as many searches as are above a setting that was lowered", async () => {
  const limiter = allow(60);
  for (let search = 0; search < 4; search += 1) {
    await limiter.wait();
    await vi.advanceTimersByTimeAsync(MINUTE);
  }
  // They end after 1, 2, 3 and 4 more minutes
  expect(paceWait(pace(2), NEVER)).toBe(3 * MINUTE);
  expect(paceWait(pace(4), NEVER)).toBe(MINUTE);
  expect(paceWait(pace(5), NEVER)).toBeLessThanOrEqual(0);
});
