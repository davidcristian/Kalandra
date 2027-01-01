import { beforeEach, describe, expect, it } from "vitest";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { createWindowPresets } from "@/web/price-check/filters/opening-tab";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";
import { createTestCreateOptions } from "@specs/helper";
import {
  CharmQuality,
  FracturedSpiritAmulet,
  MagicEmerald,
  MagicFineBelt,
  MagicGoldRing,
  RareWithImplicit,
} from "@specs/Parser/items";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";

const PSEUDO = "filters.preset_pseudo";
const BASE_ITEM = "filters.preset_base_item";

function opened(text: string) {
  const item = parseClipboard(text)._unsafeUnwrap();
  const { presets, active } = createWindowPresets(item, {
    ...createTestCreateOptions(),
    valuableSelected: true,
  });
  return {
    item,
    active,
    preset: present(presets.find((p) => p.id === active)),
  };
}

describe("the tab that the price check window opens with", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it.each([
    ["a magic ring", MagicGoldRing.rawText, BASE_ITEM],
    ["a magic jewel", MagicEmerald.rawText, BASE_ITEM],
    ["a magic charm", CharmQuality.rawText, BASE_ITEM],
    [
      "a magic belt of a low item level, which has no Base item tab",
      MagicFineBelt.rawText.replace("Item Level: 67", "Item Level: 40"),
      PSEUDO,
    ],
    [
      "a corrupted magic ring, which has none either",
      `${MagicGoldRing.rawText}--------\nCorrupted\n`,
      PSEUDO,
    ],
    ["a rare ring", RareWithImplicit.rawText, PSEUDO],
    [
      "a rare that sells for its fracture",
      FracturedSpiritAmulet.rawText,
      BASE_ITEM,
    ],
  ])("is right for %s", (_, text, tab) => {
    expect(opened(text).active).toBe(tab);
  });

  it("searches a magic ring by its base, item level, rarity, attack damage of tier 3 and empty suffix", () => {
    const { item, preset } = opened(
      MagicGoldRing.rawText.replace(/\{ Suffix[^]*$/, ""),
    );
    const { query } = createTradeRequest(preset.filters, preset.stats, item);

    expect(query.type).toBe("Gold Ring");
    expect(query.filters.type_filters?.filters).toMatchObject({
      rarity: { option: "magic" },
      ilvl: { min: 82 },
    });
    expect(
      query.stats
        .flatMap((group) => group.filters)
        .filter((stat) => !stat.disabled)
        .map(({ id }) => id),
    ).toEqual([
      "pseudo.pseudo_number_of_empty_suffix_mods",
      "implicit.stat_3917489142",
      "explicit.stat_3032590688",
    ]);
  });
});
