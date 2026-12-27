import { beforeAll, expect, it } from "vitest";
import { Wombgift } from "@specs/Parser/items";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { apiToSatisfySearch } from "@/web/price-check/trade/common";

beforeAll(async () => {
  setupTests();
  await init("en");
});

it("searches a Wombgift as an item of its level, not on the currency exchange", () => {
  const item = parseClipboard(Wombgift.rawText)._unsafeUnwrap();
  expect(item.category).toBe(Wombgift.category);

  const { presets, active } = createPresets(item, {
    league: "Standard",
    currency: undefined,
    listingType: undefined,
    collapseListings: "api",
    activateStockFilter: false,
    searchStatRange: 10,
    useEn: true,
    defaultAllSelected: false,
    valuableSelected: false,
  });
  const { stats, filters } = present(presets.find(({ id }) => id === active));

  expect(filters.itemLevel).toEqual({ value: 65, disabled: false });
  expect(apiToSatisfySearch(item, stats, filters)).toBe("trade");
});
