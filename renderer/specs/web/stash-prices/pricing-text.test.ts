import { describe, expect, it } from "vitest";
import { emptyTabText } from "@/web/stash-prices/pricing-text";
import type { ReaderState } from "@/web/stash-prices/stash-reader";

const translate = (key: string, values: Record<string, unknown>) =>
  `${key} ${JSON.stringify(values)}`;

function textFor(state: Partial<ReaderState>, account = "Name#1234") {
  return emptyTabText(
    { status: "waiting", listings: [], tabs: [], ...state },
    { tab: "kalandra", league: "Standard", account },
    translate,
  );
}

describe("the line about a tab without items", () => {
  it("names at most 5 tabs", () => {
    const tabs = ["1", "2", "3", "4", "5"];
    expect(textFor({ tabs })).toContain('"5\\""}');
    const more = textFor({ tabs: [...tabs, "6"] });
    expect(more).toContain('"5\\", ..."}');
    expect(more).not.toContain("6");
  });

  it("asks for the number of the account name only when no item was found", () => {
    expect(textFor({}, "Name")).toContain("no_account_number");
    expect(textFor({})).toContain("stash_prices.no_items {");
    expect(textFor({ tabs: ["7"] }, "Name")).toContain("no_items_in_tab");
  });

  it("is not there before a check ended", () => {
    expect(textFor({ status: "checking" })).toBeNull();
  });
});
