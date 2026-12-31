import { beforeEach, describe, expect, it } from "vitest";
import { createTestCreateOptions } from "@specs/helper";
import {
  CharmQuality,
  FracturedSpiritAmulet,
  HighCritWeapon,
  MagicEmerald,
  MagicGoldRing,
  MagicWarlordCuirass,
  NormalItem,
  RareRubyRing,
} from "@specs/Parser/items";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import type { FilterPreset } from "@/web/price-check/filters/interfaces";
import { VALUABLE_STATS } from "@/web/price-check/filters/value-filters";
import type { PresetOptions } from "@/web/price-check/preset-options";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";

const BASE_ITEM = "filters.preset_base_item";
const PHYSICAL = "Adds # to # Physical Damage to Attacks";
const ACCURACY = "# to Accuracy Rating";

function presetsOf(text: string, valuableSelected = true) {
  const item = parseClipboard(text)._unsafeUnwrap();
  expect(item.unknownModifiers).toEqual([]);
  const { presets } = createPresets(item, {
    ...createTestCreateOptions(),
    valuableSelected,
  });
  return { item, presets };
}

/** The filters that a preset searches a modifier with, each by its stat and the least value. */
function searchedModifiers({ stats }: FilterPreset) {
  return stats
    .filter(({ disabled, tag }) => !disabled && tag === "explicit")
    .map(({ statRef, roll }) => [statRef, roll?.min]);
}

function baseItemModifiers(text: string, valuableSelected = true) {
  const { presets } = presetsOf(text, valuableSelected);
  return searchedModifiers(present(presets.find(({ id }) => id === BASE_ITEM)));
}

const refsOf = (text: string) => baseItemModifiers(text).map(([ref]) => ref);

/** Returns a magic item of a high level with this modifier of tier 5. */
function magicItem(itemClass: string, base: string, modifier: string) {
  return `Item Class: ${itemClass}
Rarity: Magic
${base}
--------
Item Level: 82
--------
{ Prefix Modifier "Test" (Tier: 5) }
${modifier}
`;
}

const ATTACK_RING = MagicGoldRing.rawText.replace("(Tier: 1)", "(Tier: 4)");

describe("the modifiers that the Base item tab of a magic item searches", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("has a valuable one of any tier, and the others of tier 1 and 2", () => {
    const armour = MagicWarlordCuirass.rawText.replaceAll("Tier: 1", "Tier: 3");

    expect(refsOf(ATTACK_RING)).toEqual([PHYSICAL]);
    expect(refsOf(armour)).toEqual([
      "#% of Armour also applies to Elemental Damage",
    ]);
    expect(refsOf(armour.replace("Tier: 3", "Tier: 2"))).toEqual([
      "# to # Physical Thorns damage",
      "#% of Armour also applies to Elemental Damage",
    ]);
  });

  it("has Spirit from the exact roll of the modifier, as the Pseudo tab does", () => {
    const amulet = magicItem(
      "Amulets",
      "Solar Amulet",
      "+40(36-43) to Spirit",
    ).replace(
      "{ Prefix",
      "{ Implicit Modifier }\n+11(10-15) to Spirit\n--------\n{ Prefix",
    );
    const spiritOf = (options: Partial<PresetOptions>) => {
      const item = parseClipboard(amulet)._unsafeUnwrap();
      const all = { ...createTestCreateOptions(), defaultAllSelected: true };
      const { presets } = createPresets(item, { ...all, ...options });
      return present(presets.find(({ id }) => id === BASE_ITEM))
        .stats.filter(({ statRef }) => statRef === "# to Spirit")
        .map(({ tag, roll }) => [tag, roll?.min]);
    };

    expect(spiritOf({ valuableSelected: true })).toEqual([
      ["implicit", 10],
      ["explicit", 40],
    ]);
    expect(spiritOf({ valuableSelected: false })).toEqual([
      ["implicit", 10],
      ["explicit", 39],
    ]);
  });

  it("has only those of tier 1 and 2 with the estimated value off", () => {
    expect(baseItemModifiers(ATTACK_RING, false)).toEqual([]);
    expect(
      baseItemModifiers(ATTACK_RING.replace("Tier: 3", "Tier: 2"), false),
    ).toEqual([[PHYSICAL, 11]]);
  });

  it("has a valuable one of a low item level only when the Pseudo tab has it too", () => {
    const low = (suffix: string) =>
      MagicGoldRing.rawText
        .replace("Item Level: 82", "Item Level: 70")
        .replace(/\{ Suffix[^]*$/, `{ Suffix Modifier "of Test" ${suffix}\n`);
    const texts = [
      low("(Tier: 1) }\n+45(41-45)% to Cold Resistance"),
      low("(Tier: 1) }\n+205(195-235) to Accuracy Rating"),
      low("(Tier: 4) }\n+30(26-30)% to Cold Resistance"),
    ];

    expect(texts.map(refsOf)).toEqual([[PHYSICAL], [ACCURACY], []]);
    expect(
      texts.map((text) => searchedModifiers(presetsOf(text).presets[0])),
    ).toEqual([[[PHYSICAL, expect.any(Number)]], [], []]);
  });

  it("leaves off what a weapon's DPS and critical hit chance count in the Pseudo tab", () => {
    const talisman = HighCritWeapon.rawText.replaceAll("Tier: 1", "Tier: 5");

    expect(refsOf(talisman)).toEqual([
      "#% increased Elemental Damage with Attacks",
    ]);
  });

  it("has each valuable stat that the Pseudo tab has, and no stat twice", () => {
    const resistance = `{ Suffix Modifier "Test" (Tier: 1) }
+45(41-45)% to Cold Resistance
`;
    const searches = [...VALUABLE_STATS].map((ref) => {
      const text = ref.replace(/^#(?=%? to )/, "+#").replaceAll("#", "12");
      const { item, presets } = presetsOf(
        magicItem("Rings", "Gold Ring", text) + resistance,
      );
      const [pseudo, baseItem] = presets.map(({ filters, stats }) =>
        createTradeRequest(filters, stats, item)
          .query.stats.flatMap((group) => group.filters)
          .filter(({ disabled }) => !disabled)
          .map(({ id }) => id)
          .toSorted(),
      );
      return { ref, pseudo, baseItem };
    });

    for (const { ref, pseudo, baseItem } of searches) {
      expect(pseudo, ref).toEqual([
        expect.stringMatching(/^explicit\./),
        "pseudo.pseudo_total_elemental_resistance",
      ]);
      expect(baseItem, ref).toEqual(pseudo);
    }
  });
});

const RARE_RING = RareRubyRing.rawText.replace(/\{ Suffix Modifier[^]*$/, "");
const JEWEL = MagicEmerald.rawText.replaceAll("Tier: 1", "Tier: 3");
const TABLET = `Item Class: Tablet
Rarity: Magic
Challenger's Ritual Tablet
--------
Item Level: 80
--------
{ Implicit Modifier }
Adds Ritual Altars to a Map
10 uses remaining
--------
{ Prefix Modifier "Challenger's" (Tier: 3) }
Monsters have 14(10-15)% increased Effectiveness
--------
Can be used in a personal Map Device to add modifiers to a Map.
`;
const FLASK = `Item Class: Life Flasks
Rarity: Magic
Bountiful Ultimate Life Flask
--------
Item Level: 82
--------
{ Prefix Modifier "Bountiful" (Tier: 3) }
30(28-33)% increased Charges
`;

describe("the tabs without the valuable modifiers", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it.each([
    ["a rare ring", RARE_RING, BASE_ITEM],
    ["a fractured base", FracturedSpiritAmulet.rawText, BASE_ITEM],
    ["a magic jewel", JEWEL, BASE_ITEM],
    ["a magic charm", CharmQuality.rawText, BASE_ITEM],
    ["a normal item", NormalItem.rawText, "filters.preset_exact"],
    ["a magic tablet", TABLET, "filters.preset_exact"],
    ["a magic flask", FLASK, "filters.preset_exact"],
  ])("are the same for %s with the estimated value on", (_, text, tab) => {
    const statsOf = (valuableSelected: boolean) =>
      present(
        presetsOf(text, valuableSelected).presets.find(({ id }) => id === tab),
      ).stats;

    expect(statsOf(true)).toEqual(statsOf(false));
  });
});
