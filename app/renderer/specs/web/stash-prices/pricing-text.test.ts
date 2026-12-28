import { expect, it } from "vitest";
import type { PauseReason } from "@/web/stash-prices/search-hold";
import { barText } from "@/web/stash-prices/pricing-text";

it.each<[string, PauseReason | null, string]>([
  ["nothing more", null, ""],
  ["a held search", "busy", " · pricing_busy {}"],
  ["an open price check", "price-check-open", " · pricing_price_check_open {}"],
])("the bar says how many items are priced, and %s", (_, paused, more) => {
  const text = barText({ done: 3, total: 20 }, paused, (key, values) =>
    [key.replace("stash_prices.", ""), JSON.stringify(values)].join(" "),
  );
  expect(text).toBe(`priced {"done":3,"total":20}${more}`);
});

it("the bar counts nothing before the first item", () => {
  expect(barText({ done: 0, total: 0 }, null, (key) => key)).toBe("");
});
