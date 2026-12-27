import { beforeEach, describe, expect, it } from "vitest";
import { createTestCreateOptions } from "@specs/helper";
import { CharmQuality, TempleTablet } from "@specs/Parser/items";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { ItemRarity, parseClipboard } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { FilterTag } from "@/web/price-check/filters/interfaces";

describe("the filters of an item that sells by its base", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("has the explicit modifiers of a rare tablet with five of them", () => {
    const tablet = parseClipboard(TempleTablet.rawText)._unsafeUnwrap();
    const explicit = tablet.newMods.filter(
      (mod) => mod.info.type === "explicit",
    );
    const five = [0, 1, 2, 3, 4].map((i) => explicit[i % explicit.length]);
    const item = { ...tablet, rarity: ItemRarity.Rare, newMods: five };

    const { presets } = createPresets(item, createTestCreateOptions());

    expect(presets).toHaveLength(1);
    expect(presets[0].stats.map((filter) => filter.tag)).toContain(
      FilterTag.Explicit,
    );
  });

  it("searches a charm by its base in every preset", () => {
    const item = parseClipboard(CharmQuality.rawText)._unsafeUnwrap();
    const { presets } = createPresets(item, createTestCreateOptions());

    expect(presets.map(({ filters }) => filters.searchRelaxed)).toEqual(
      presets.map(() => ({ category: item.category, disabled: true })),
    );
  });
});
