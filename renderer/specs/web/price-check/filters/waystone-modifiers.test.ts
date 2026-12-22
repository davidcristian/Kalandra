import { beforeEach, describe, expect, it } from "vitest";
import { createTestCreateOptions } from "@specs/helper";
import { Map8Mod, RareMap, TestItem } from "@specs/Parser/items";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";

const MODIFIER_COUNT = "pseudo.pseudo_number_of_affix_mods";

function countFilters(testItem: TestItem) {
  const item = parseClipboard(testItem.rawText)._unsafeUnwrap();
  const { presets } = createPresets(item, createTestCreateOptions());
  const { query } = createTradeRequest(
    presets[0].filters,
    presets[0].stats,
    item,
  );
  return query.stats[0].filters.filter(({ id }) => id === MODIFIER_COUNT);
}

describe("the modifier count filter of a waystone", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("searches for at least eight modifiers when the waystone has eight", () => {
    expect(countFilters(Map8Mod)).toEqual([
      expect.objectContaining({ value: { min: 8 }, disabled: false }),
    ]);
  });

  it("is left out for fewer modifiers", () => {
    expect(countFilters(RareMap)).toEqual([]);
  });
});
