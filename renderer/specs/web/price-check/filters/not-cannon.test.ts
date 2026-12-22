import { beforeEach, describe, expect, it } from "vitest";
import { createTestCreateOptions } from "@specs/helper";
import { HighDamageRareItem, RareItem, TestItem } from "@specs/Parser/items";
import { setupTests } from "@specs/vitest.setup";
import { init, ITEM_BY_REF } from "@/assets/data";
import { ItemRarity, parseClipboard } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";

const CANNON_IMPLICIT = "implicit.stat_3663551379";

function notGroups(item: ReturnType<typeof parsed>) {
  return createPresets(item, createTestCreateOptions()).presets.map(
    ({ filters, stats }) =>
      createTradeRequest(filters, stats, item).query.stats.filter(
        (group) => group.type === "not",
      ),
  );
}

function parsed(testItem: TestItem) {
  return parseClipboard(testItem.rawText)._unsafeUnwrap();
}

describe("the search of a crossbow", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("leaves out cannons in every preset", () => {
    const groups = notGroups(parsed(HighDamageRareItem));

    expect(groups.length).toBeGreaterThan(0);
    for (const group of groups) {
      expect(group).toEqual([
        {
          type: "not",
          filters: [
            expect.objectContaining({ id: CANNON_IMPLICIT, disabled: false }),
          ],
        },
      ]);
    }
  });

  it("has no such filter for a bow or a unique crossbow", () => {
    const unique = { ...parsed(HighDamageRareItem), rarity: ItemRarity.Unique };

    expect(notGroups(parsed(RareItem)).flat()).toEqual([]);
    expect(notGroups(unique).flat()).toEqual([]);
  });

  it("searches a cannon by its base in every preset, not by the crossbow category", () => {
    const [info] = ITEM_BY_REF("ITEM", "Trarthan Cannon") ?? [];
    const cannon = { ...parsed(HighDamageRareItem), info };
    const { presets } = createPresets(cannon, createTestCreateOptions());

    expect(notGroups(cannon).flat()).toEqual([]);
    for (const { filters } of presets) {
      expect(filters.searchExact.baseType).toBe("Trarthan Cannon");
      expect(filters.searchRelaxed).toBeUndefined();
    }
  });
});
