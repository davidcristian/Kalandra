import { expect, it } from "vitest";
import { LONGEST_NEXT, readAsk } from "../src/messages.ts";
import { newPlan, planAfter, writePlan } from "../src/searches.ts";

/** Far more than the 18 ms that it took on 2026-12-30, so that a busy computer passes too. */
const MOST_MS = 1000;

it("writes and reads a plan of 66,000 listings in a short time", () => {
  const ids = Array.from(
    { length: 66_000 },
    (_, index) => `${String(index).padStart(12, "0")}${"f".repeat(52)}`,
  );
  const before = {
    ...newPlan(),
    seen: ids.slice(50).map((id) => id.slice(0, 12)),
  };
  const started = performance.now();
  const { plan, ids: found } = planAfter(before, {
    ids: ids.slice(0, 50),
    total: 66_000,
    isExact: false,
  });
  const next = writePlan(plan);
  const ask = readAsk({
    ask: "find",
    id: 1,
    account: "Sample#1234",
    league: "Standard",
    from: next,
  });
  const took = performance.now() - started;
  expect(found).toHaveLength(50);
  expect(next?.length).toBeGreaterThan(66_000 * 15);
  expect(next?.length).toBeLessThanOrEqual(LONGEST_NEXT);
  expect(ask).toMatchObject({
    ask: "find",
    from: { seen: { length: 66_000 } },
  });
  expect(took).toBeLessThan(MOST_MS);
});
