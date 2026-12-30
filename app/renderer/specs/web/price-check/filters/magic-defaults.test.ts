import { beforeEach, describe, expect, it } from "vitest";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import type { FilterPreset } from "@/web/price-check/filters/interfaces";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";
import { createTestCreateOptions } from "@specs/helper";
import {
  CharmQuality,
  MagicEmerald,
  MagicGoldRing,
  MagicItem,
  RareItem,
  RareMap,
  RareWithImplicit,
} from "@specs/Parser/items";
import { setupTests } from "@specs/vitest.setup";

const PSEUDO = "filters.preset_pseudo";
const BASE_ITEM = "filters.preset_base_item";

const MAGIC_WAYSTONE = RareMap.rawText
  .replace("Rarity: Rare\nDesolate Route\n", "Rarity: Magic\n")
  .replace(
    /\{ Prefix Modifier "Painful[^{]*\{ Suffix Modifier "of Splitting[^{]*/,
    "",
  );

function search(text: string, valuableSelected = true) {
  const item = parseClipboard(text)._unsafeUnwrap();
  const { presets } = createPresets(item, {
    ...createTestCreateOptions(),
    valuableSelected,
  });
  const rarityOf = ({ filters, stats }: FilterPreset) =>
    createTradeRequest(filters, stats, item).query.filters.type_filters?.filters
      .rarity?.option;
  return {
    item,
    presets,
    rarities: () => presets.map((preset) => [preset.id, rarityOf(preset)]),
  };
}

const PREFIX_ONLY = MagicGoldRing.rawText.replace(/\{ Suffix[^]*$/, "");
const SUFFIX_ONLY = MagicGoldRing.rawText.replace(/\{ Prefix[^{]*/, "");

/** Returns the empty modifiers that the Pseudo tab searches, and its filter for them. */
function emptyModifiers(text: string, valuableSelected = true) {
  const { item, presets } = search(text, valuableSelected);
  const { id, filters, stats } = presets[0];
  expect(id).toBe(PSEUDO);
  const { query } = createTradeRequest(filters, stats, item);
  return {
    searched: query.stats
      .flatMap((group) => group.filters)
      .filter((stat) => !stat.disabled && stat.id.includes("number_of_empty"))
      .map((stat) => [stat.id, stat.value?.min]),
    filter: stats.find(({ tradeId }) => tradeId[0].includes("has_empty")),
  };
}

describe("the empty prefix or suffix that a search sends", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it.each([
    ["suffix", PREFIX_ONLY],
    ["prefix", SUFFIX_ONLY],
  ])("is the %s of a magic item without one", (empty, text) => {
    const sent = [[`pseudo.pseudo_number_of_empty_${empty}_mods`, 1]];

    const { searched, filter } = emptyModifiers(text);
    expect(searched).toEqual(sent);
    expect(filter).toMatchObject({ disabled: false, hidden: undefined });
    expect(emptyModifiers(text, false).searched).toEqual(sent);
  });

  it.each([
    ["with both", MagicGoldRing.rawText],
    ["that is corrupted", `${PREFIX_ONLY}--------\nCorrupted\n`],
  ])("is none for a magic item %s", (_, text) => {
    expect(emptyModifiers(text)).toEqual({ searched: [], filter: undefined });
  });

  it("is none for a rare item, whose filter is hidden", () => {
    const { searched, filter } = emptyModifiers(RareWithImplicit.rawText);

    expect(searched).toEqual([]);
    expect(filter).toMatchObject({
      disabled: true,
      hidden: "filters.hide_empty_mod",
    });
  });
});

describe("the rarity that a search sends", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it.each([
    ["a crafting base", MagicGoldRing.rawText, [PSEUDO, BASE_ITEM]],
    ["a weapon of a low item level", MagicItem.rawText, [PSEUDO]],
    [
      "a corrupted ring",
      `${MagicGoldRing.rawText}--------\nCorrupted\n`,
      [PSEUDO],
    ],
    ["a jewel", MagicEmerald.rawText, [PSEUDO, BASE_ITEM]],
    ["a charm", CharmQuality.rawText, [PSEUDO, BASE_ITEM]],
    ["a waystone", MAGIC_WAYSTONE, [PSEUDO]],
  ])("is magic for %s that is magic, in each tab", (_, text, tabs) => {
    const magic = tabs.map((tab) => [tab, "magic"]);

    expect(search(text).rarities()).toEqual(magic);
    expect(search(text, false).rarities()).toEqual(magic);
  });

  it("is every one but unique with the Magic filter off", () => {
    const { presets, rarities } = search(MagicGoldRing.rawText);
    for (const { filters } of presets) {
      if (filters.rarity?.value !== "magic") throw new Error("not magic");
      filters.rarity.disabled = true;
    }

    expect(rarities()).toEqual([
      [PSEUDO, "nonunique"],
      [BASE_ITEM, "nonunique"],
    ]);
  });

  it("is every one but unique for a rare item", () => {
    expect(search(RareItem.rawText).rarities()[0]).toEqual([
      PSEUDO,
      "nonunique",
    ]);
  });
});
