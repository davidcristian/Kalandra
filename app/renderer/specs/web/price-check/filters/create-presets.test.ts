import { beforeEach, describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { createTestCreateOptions } from "@specs/helper";
import {
  FracturedSpiritAmulet,
  MagicJewel,
  RareJewel,
  RareMap,
  RareWithImplicit,
  TestItem,
} from "@specs/Parser/items";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";

const PSEUDO = "filters.preset_pseudo";
const BASE_ITEM = "filters.preset_base_item";

describe("createPresets base item tab", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it.each([
    ["rare waystone", false, RareMap, 80],
    ["rare jewel", false, RareJewel, 79],
    ["magic jewel", true, MagicJewel, 79],
    ["rare ring of a high item level", true, RareWithImplicit, 79],
  ])(
    "gives a %s the Base item tab: %s",
    (_, baseItem: boolean, testItem: TestItem, itemLevel: number) => {
      const item = parseClipboard(testItem.rawText)._unsafeUnwrap();
      expect(item.category).toBe(testItem.category);
      expect(item.itemLevel).toBe(itemLevel);

      const { presets, active } = createPresets(
        item,
        createTestCreateOptions(),
      );

      expect(presets.map((preset) => preset.id)).toEqual(
        baseItem ? [PSEUDO, BASE_ITEM] : [PSEUDO],
      );
      expect(active).toBe(PSEUDO);
    },
  );

  it("searches the fracture, the empty modifiers, the base and its item level only in the Base item tab", () => {
    const item = parseClipboard(FracturedSpiritAmulet.rawText)._unsafeUnwrap();
    const { presets } = createPresets(item, {
      ...createTestCreateOptions(),
      valuableSelected: true,
    });
    const searches = presets.map(({ id, filters, stats }) => {
      const { query } = createTradeRequest(filters, stats, item);
      const type = query.filters.type_filters?.filters;
      return {
        id,
        base: query.type,
        category: type?.category?.option,
        itemLevel: type?.ilvl?.min,
        stats: query.stats
          .flatMap((group) => group.filters)
          .filter(({ disabled }) => !disabled)
          .map((filter) => [filter.id, filter.value?.min]),
      };
    });

    expect(searches).toEqual([
      {
        id: PSEUDO,
        base: undefined,
        category: "accessory.amulet",
        itemLevel: undefined,
        stats: [["explicit.stat_3981240776", 50]],
      },
      {
        id: BASE_ITEM,
        base: "Solar Amulet",
        category: undefined,
        itemLevel: 81,
        stats: [
          ["pseudo.pseudo_number_of_empty_affix_mods", 4],
          ["fractured.stat_3981240776", 50],
        ],
      },
    ]);
  });
});
