import { beforeAll, describe, expect, it } from "vitest";
import { init, StatBetter, type Stat } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { ModifierType, type StatCalculated } from "@/parser/modifiers";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { calculatedStatToFilter } from "@/web/price-check/filters/create-stat-filters";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";
import { createTestCreateOptions } from "@specs/helper";
import { UniqueItem } from "@specs/Parser/items";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";

const ID = "enchant.stat_1263439668";

/** An enchantment whose options 52 and 69 have the same text, as two of the game's monster modifiers do. */
function enchantment(option: number, byValue?: true): StatCalculated {
  const stat: Stat = {
    ref: "When stealing #, instead gain a random Shrine buff for 20 seconds",
    better: StatBetter.NotComparable,
    matchers: [
      [32, "Slow Resistant"],
      [52, "Shroud Walker"],
      [69, "Shroud Walker"],
    ].map(([value, name]) => ({
      string: `When stealing ${name}, instead gain a random Shrine buff for 20 seconds`,
      value: Number(value),
    })),
    trade: { ids: { enchant: [ID] }, option: true, byValue },
  };
  const roll = { value: option, min: option, max: option, option };
  const translation = present(
    stat.matchers.find(({ value }) => value === option),
  );
  const parsed = {
    stat,
    translation,
    roll: { ...roll, dp: false, unscalable: false },
  };
  const info = { type: ModifierType.Enchant, tags: [] };
  return {
    stat,
    type: ModifierType.Enchant,
    sources: [
      { modifier: { info, stats: [parsed] }, stat: parsed, contributes: roll },
    ],
  };
}

/** The filter of the enchantment on a unique, and the stat groups of the search with only that filter. */
function check(calc: StatCalculated, disabled = false) {
  const item = parseClipboard(UniqueItem.rawText)._unsafeUnwrap();
  const [{ filters }] = createPresets(item, createTestCreateOptions()).presets;
  const filter = { ...calculatedStatToFilter(calc, 10, item), disabled };
  return {
    filter,
    groups: createTradeRequest(filters, [filter], item).query.stats,
  };
}

beforeAll(async () => {
  setupTests();
  await init("en");
});

describe("the option of a stat", () => {
  it("is searched as the value of the stat's one id", () => {
    const { filter, groups } = check(enchantment(32, true));

    expect(filter.text).toBe(
      "When stealing Slow Resistant, instead gain a random Shrine buff for 20 seconds",
    );
    expect(filter.roll).toBeUndefined();
    expect(groups).toEqual([
      {
        type: "and",
        filters: [{ id: ID, value: { min: 32, max: 32 }, disabled: false }],
      },
    ]);
  });

  it("is searched by every number that has its text", () => {
    for (const option of [52, 69]) {
      expect(check(enchantment(option, true)).groups).toEqual([
        { type: "and", filters: [] },
        {
          type: "count",
          value: { min: 1 },
          disabled: false,
          filters: [
            { id: ID, value: { min: 52, max: 52 }, disabled: false },
            { id: ID, value: { min: 69, max: 69 }, disabled: false },
          ],
        },
      ]);
    }
  });

  it("stays in the search as a disabled filter when the user turns it off", () => {
    expect(check(enchantment(32, true), true).groups[0].filters).toEqual([
      { id: ID, value: { min: 32, max: 32 }, disabled: true },
    ]);
  });

  it("is the end of the id when the trade site has an id for each option", () => {
    expect(check(enchantment(52)).groups).toEqual([
      {
        type: "and",
        filters: [{ id: `${ID}|52`, value: {}, disabled: false }],
      },
    ]);
  });
});
