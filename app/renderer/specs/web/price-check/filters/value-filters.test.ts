import { beforeEach, describe, expect, it } from "vitest";
import { init } from "@/assets/data";
import { ParsedItem, parseClipboard } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";
import { createTestCreateOptions } from "@specs/helper";
import {
  HypnoticKnuckle,
  MagicEmerald,
  MagicGoldRing,
  MagicWarlordCuirass,
  Map8ModDropChance,
  RareBleedingRuby,
  RareDagger,
  RareEmerald,
  RareGoldAmulet,
  RareGoldRing,
  RareManaBoots,
  RareMap,
  RareMinionAmulet,
  RareRageRuby,
  RareRubyRing,
  RareSpiritAmulet,
  RareWand,
  WandRareItem,
} from "@specs/Parser/items";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";

const PHYSICAL = "Adds # to # Physical Damage to Attacks";
const CRIT_BONUS = "#% increased Critical Damage Bonus";
const MANA_ON_KILL = "Gain # Mana per enemy killed";
const ARMOUR_FOR_ELEMENTAL = "#% of Armour also applies to Elemental Damage";

function parsed(text: string): ParsedItem {
  return parseClipboard(text)._unsafeUnwrap();
}

function activeStats(item: ParsedItem, valuableSelected: boolean) {
  const { presets, active } = createPresets(item, {
    ...createTestCreateOptions(),
    valuableSelected,
  });
  return presets.find((preset) => preset.id === active)?.stats ?? [];
}

/** The stat refs of the explicit filters the active preset turns on. */
function tickedExplicits(item: ParsedItem, valuableSelected: boolean) {
  return activeStats(item, valuableSelected)
    .filter((filter) => filter.tag === "explicit" && !filter.disabled)
    .map((filter) => filter.statRef);
}

/** The stat refs of every filter the active preset turns on, and the rarity its search sends. */
function defaultSearch(item: ParsedItem, valuableSelected: boolean) {
  const { presets, active } = createPresets(item, {
    ...createTestCreateOptions(),
    valuableSelected,
  });
  const { filters, stats } = present(
    presets.find((preset) => preset.id === active),
  );
  const { query } = createTradeRequest(filters, stats, item);
  return {
    ticked: stats.filter((stat) => !stat.disabled).map((stat) => stat.statRef),
    rarity: query.filters.type_filters?.filters.rarity?.option,
    itemLevel: query.filters.type_filters?.filters.ilvl?.min,
  };
}

describe("enableValuableFilters", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("turns on the valuable stats of a rare and no other", () => {
    const gloves = parsed(HypnoticKnuckle.rawText);
    const mana = activeStats(gloves, true).find(
      (filter) => filter.statRef === MANA_ON_KILL,
    );

    expect(tickedExplicits(gloves, true)).toEqual([PHYSICAL, CRIT_BONUS]);
    expect(mana?.disabled).toBe(true);
    expect(tickedExplicits(gloves, false)).toEqual([]);
  });

  it("turns on a valuable stat at any tier, and a stat that is not valuable at none", () => {
    const lowCrit = HypnoticKnuckle.rawText.replace(
      '"of Ferocity" (Tier: 1)',
      '"of Ferocity" (Tier: 5)',
    );
    const topMana = HypnoticKnuckle.rawText.replace(
      '"of Consumption" (Tier: 4)',
      '"of Consumption" (Tier: 1)',
    );

    expect(tickedExplicits(parsed(lowCrit), true)).toEqual([
      PHYSICAL,
      CRIT_BONUS,
    ]);
    expect(tickedExplicits(parsed(topMana), true)).toEqual([
      PHYSICAL,
      CRIT_BONUS,
    ]);
  });

  it("searches a magic crafting base by its valuable stats", () => {
    const ring = parsed(MagicGoldRing.rawText);

    expect(defaultSearch(ring, true)).toEqual({
      ticked: ["#% total Elemental Resistance", PHYSICAL],
      rarity: "magic",
    });
    expect(defaultSearch(ring, false)).toEqual({
      ticked: ["#% total Elemental Resistance"],
      rarity: "magic",
    });
  });

  it("searches the suffix that makes a magic armour valuable, and not its implicit with the same text", () => {
    const armour = parsed(MagicWarlordCuirass.rawText);
    const ticked = activeStats(armour, true).filter((stat) => !stat.disabled);

    expect(ticked.map(({ statRef, tag }) => [statRef, tag])).toEqual([
      ["Armour: #", "property"],
      [ARMOUR_FOR_ELEMENTAL, "explicit"],
    ]);
    expect(defaultSearch(armour, true).itemLevel).toBeUndefined();
  });

  it("searches a magic crafting base without a valuable stat from its item level up", () => {
    const thornsOnly = (level: number) =>
      parsed(
        MagicWarlordCuirass.rawText
          .replace("Item Level: 81", `Item Level: ${level}`)
          .replace(/\{ Suffix[^]*$/, ""),
      );

    expect(defaultSearch(thornsOnly(81), true)).toEqual({
      ticked: ["Armour: #", "# Empty Modifier"],
      rarity: "magic",
      itemLevel: 81,
    });
    expect(defaultSearch(thornsOnly(81), false).itemLevel).toBeUndefined();
    expect(defaultSearch(thornsOnly(78), true).itemLevel).toBeUndefined();
  });

  it("takes a magic item as a crafting base from 3 levels below the highest useful item level", () => {
    const atLevel = (level: number) =>
      tickedExplicits(
        parsed(
          MagicGoldRing.rawText
            .replace("Item Level: 82", `Item Level: ${level}`)
            .replace("(Tier: 1)", "(Tier: 2)"),
        ),
        true,
      );

    expect([atLevel(79), atLevel(78)]).toEqual([[PHYSICAL], []]);
  });

  describe("a magic item of a low item level", () => {
    const ring = MagicGoldRing.rawText.replace("Level: 82", "Level: 60");
    const ticked = (text: string) => tickedExplicits(parsed(text), true);

    it("is a crafting base with a searched modifier of tier 1, at any item level", () => {
      expect(ticked(ring)).toEqual([PHYSICAL]);
      expect(defaultSearch(parsed(ring), true).itemLevel).toBeUndefined();
      expect(tickedExplicits(parsed(ring), false)).toEqual([]);
    });

    it("is none without one, or when nobody can craft on it", () => {
      const texts = [
        ring.replace("(Tier: 1)", "(Tier: 2)"),
        `${ring}--------\nCorrupted\n`,
      ];
      expect(texts.map(ticked)).toEqual([[], []]);
    });

    it("is none when the modifier of tier 1 is not searched", () => {
      const armour = (tier: number) =>
        MagicWarlordCuirass.rawText
          .replace("Item Level: 81", "Item Level: 60")
          .replace(
            '"of Thermokryptance" (Tier: 1)',
            `"of Thermokryptance" (Tier: ${tier})`,
          );
      expect(ticked(armour(1))).toEqual([ARMOUR_FOR_ELEMENTAL]);
      expect(ticked(armour(2))).toEqual([]);
    });
  });

  it("leaves the modifiers of a magic crafting base off when none of them is valuable", () => {
    const ring = parsed(
      MagicGoldRing.rawText
        .replace("Razor-sharp Gold Ring of Haast", "Precise Gold Ring")
        .replace(
          /\{ Prefix[^]*$/,
          `{ Prefix Modifier "Precise" (Tier: 1) }
+205(195-235) to Accuracy Rating
{ Suffix Modifier "of the Phantom" (Tier: 1) }
+33(31-33) to Dexterity
`,
        ),
    );

    expect(defaultSearch(ring, true)).toEqual({
      ticked: [],
      rarity: "magic",
      itemLevel: 82,
    });
  });

  it("searches Spirit from the exact roll, and other stats a little below theirs", () => {
    const minOf = (valuableSelected: boolean, ref: string) =>
      activeStats(parsed(RareSpiritAmulet.rawText), valuableSelected).find(
        ({ statRef }) => statRef === ref,
      )?.roll?.min;

    expect(minOf(true, "# to Spirit")).toBe(50);
    expect(minOf(false, "# to Spirit")).toBe(47);
    expect(minOf(true, "#% increased Rarity of Items found")).toBe(13);
  });

  it("leaves a magic item that cannot be crafted on as it is", () => {
    const corrupted = parsed(`${MagicGoldRing.rawText}--------\nCorrupted\n`);

    expect(corrupted.isCorrupted).toBe(true);
    expect(tickedExplicits(corrupted, true)).toEqual([]);
    expect(defaultSearch(corrupted, true).rarity).toBe("magic");
  });

  it("searches a magic jewel by all its modifiers, also those that are not valuable on other items", () => {
    const jewel = parsed(MagicEmerald.rawText);

    expect(defaultSearch(jewel, true)).toEqual({
      ticked: ["#% increased Projectile Damage", "#% increased Attack Speed"],
      rarity: "magic",
      itemLevel: undefined,
    });
    expect(tickedExplicits(jewel, false)).toEqual([]);
  });

  it("searches a corrupted magic jewel by its modifiers too", () => {
    const corrupted = parsed(`${MagicEmerald.rawText}--------\nCorrupted\n`);

    expect(tickedExplicits(corrupted, true)).toHaveLength(2);
  });

  it("searches a rare jewel by its damage and speed, and not by its other modifiers", () => {
    expect(tickedExplicits(parsed(RareEmerald.rawText), true)).toEqual([
      "#% increased Damage with Bows",
      "#% increased Attack Speed",
    ]);
  });

  it("searches a rare jewel by its Rage and ailments too, and not by a banner's duration", () => {
    expect(tickedExplicits(parsed(RareRageRuby.rawText), true)).toEqual([
      "# to Maximum Rage",
      "#% increased Melee Damage",
    ]);
    expect(tickedExplicits(parsed(RareBleedingRuby.rawText), true)).toEqual([
      "#% increased Magnitude of Bleeding you inflict",
      "#% increased Melee Damage",
      "Gain # Rage on Melee Hit",
    ]);
  });

  it("counts the damage of a jewel as valuable on no other item", () => {
    const gloves = parsed(
      HypnoticKnuckle.rawText.replace(
        "Gain 15(15-20) Mana per enemy killed",
        "10(9-12)% increased Damage with Bows",
      ),
    );

    expect(activeStats(gloves, true).map((stat) => stat.statRef)).toContain(
      "#% increased Damage with Bows",
    );
    expect(tickedExplicits(gloves, true)).toEqual([PHYSICAL, CRIT_BONUS]);
  });

  it("searches a rare waystone by its bonuses, and not by its revives or modifiers", () => {
    const { presets, active } = createPresets(
      parsed(Map8ModDropChance.rawText),
      { ...createTestCreateOptions(), valuableSelected: true },
    );
    const { filters, stats } = present(
      presets.find((preset) => preset.id === active),
    );
    const { query } = createTradeRequest(
      filters,
      stats,
      parsed(Map8ModDropChance.rawText),
    );

    expect(
      stats.filter((stat) => !stat.disabled).map((stat) => stat.statRef),
    ).toEqual([
      "# Modifiers",
      "Monster Pack Size: #",
      "Waystone Drop Chance: #%",
      "Monster Rarity: #%",
      "Monster Effectiveness: #%",
    ]);
    expect(query.filters.map_filters?.filters).toMatchObject({
      map_packsize: { min: 26 },
      map_rare_monsters: { min: 43 },
      map_magic_monsters: { min: 39 },
      map_bonus: { min: 125 },
    });
  });

  it("leaves the bonuses of a waystone off without the estimated value, and of a magic waystone", () => {
    const magic = RareMap.rawText
      .replace("Rarity: Rare\nDesolate Route\n", "Rarity: Magic\n")
      .replace(
        /\{ Prefix Modifier "Painful[^{]*\{ Suffix Modifier "of Splitting[^{]*/,
        "",
      );
    const ticked = (text: string, valuableSelected: boolean) =>
      activeStats(parsed(text), valuableSelected).filter(
        (stat) => !stat.disabled,
      );

    expect(ticked(RareMap.rawText, true)).toHaveLength(3);
    expect(ticked(RareMap.rawText, false)).toEqual([]);
    expect(ticked(magic, true)).toEqual([]);
  });

  it("searches a rare wand by the damage it gains, and not by its other modifiers", () => {
    expect(defaultSearch(parsed(RareWand.rawText), true).ticked).toEqual([
      "Gain #% of Damage as Extra Lightning Damage",
    ]);
  });

  it.each([
    { chaosTier: 3, physicalTier: 4, damage: ["#% increased Chaos Damage"] },
    { chaosTier: 4, physicalTier: 3, damage: [PHYSICAL] },
    { chaosTier: 4, physicalTier: 4, damage: ["#% increased Chaos Damage"] },
  ])(
    "searches a rare with Chaos Damage of tier $chaosTier and attack damage of tier $physicalTier by the better one",
    ({ chaosTier, physicalTier, damage }) => {
      const ring = RareRubyRing.rawText
        .replace('"Darkened" (Tier: 3)', `"Darkened" (Tier: ${chaosTier})`)
        .replace('"Annealed" (Tier: 4)', `"Annealed" (Tier: ${physicalTier})`);

      expect(tickedExplicits(parsed(ring), true).toSorted()).toEqual(
        [...damage, "#% increased Rarity of Items found"].toSorted(),
      );
    },
  );

  it.each([
    ["28(24-28)% increased Fire Damage", "#% increased Fire Damage"],
    ["28(24-28)% increased Chaos Damage", "#% increased Chaos Damage"],
  ])(
    "keeps the attack damage beside %s of the same type",
    (line, increased) => {
      const type = increased.includes("Fire") ? "Fire damage" : "Chaos Damage";
      const ring = RareRubyRing.rawText
        .replace("28(24-28)% increased Chaos Damage", line)
        .replace("Physical Damage to Attacks", `${type} to Attacks`);

      expect(tickedExplicits(parsed(ring), true)).toEqual(
        expect.arrayContaining([increased, `Adds # to # ${type} to Attacks`]),
      );
    },
  );

  it("keeps only the better one of Cast Speed and attack damage", () => {
    const ring = RareRubyRing.rawText.replace(
      "28(24-28)% increased Chaos Damage",
      "20(17-20)% increased Cast Speed",
    );

    expect(tickedExplicits(parsed(ring), true).toSorted()).toEqual([
      "#% increased Cast Speed",
      "#% increased Rarity of Items found",
    ]);
  });

  describe("levels of Minion Skills beside the player's own hits", () => {
    const MINIONS = "# to Level of all Minion Skills";
    const amulet = RareMinionAmulet.rawText;
    const ticked = (text: string) => tickedExplicits(parsed(text), true);

    it("leaves out the Critical Damage Bonus of an amulet with a better tier of levels", () => {
      expect(ticked(amulet)).toEqual(["# to Spirit", MINIONS]);
    });

    it("leaves it out at the same tier too", () => {
      expect(ticked(amulet.replace("(Tier: 3)", "(Tier: 2)"))).toEqual([
        "# to Spirit",
        MINIONS,
      ]);
    });

    it("leaves out the levels when the hits have the better tier", () => {
      expect(ticked(amulet.replace("(Tier: 3)", "(Tier: 1)"))).toEqual([
        "# to Spirit",
        CRIT_BONUS,
      ]);
    });

    it("keeps the hits beside levels of all skills", () => {
      expect(ticked(amulet.replace("all Minion Skills", "all Skills"))).toEqual(
        ["# to Spirit", CRIT_BONUS, "# to Level of all Skills"],
      );
    });
  });

  describe("the Mana of an armour", () => {
    const MANA = "+# total maximum Mana";
    const boots = RareManaBoots.rawText;
    const hasMana = (text: string, valuableSelected = true) =>
      defaultSearch(parsed(text), valuableSelected).ticked.includes(MANA);

    it("is searched beside the Energy Shield and the resistances of boots", () => {
      const { ticked } = defaultSearch(parsed(boots), true);

      expect(ticked.toSorted()).toEqual([
        "#% total Elemental Resistance",
        MANA,
        "Energy Shield: #",
      ]);
      expect(hasMana(boots, false)).toBe(false);
    });

    it.each([
      ["Gloves", "Vaal Gloves", true],
      ["Body Armours", "Vile Robe", true],
      ["Helmets", "Kamasan Tiara", false],
    ])("for %s, %s: %s", (itemClass, base, expected) => {
      const item = boots
        .replace("Item Class: Boots", `Item Class: ${itemClass}`)
        .replace("Sekhema Sandals", base);

      expect(hasMana(item)).toBe(expected);
    });

    it("is not searched for a lower tier, whatever the tier of the Intelligence", () => {
      expect(
        hasMana(boots.replace('"Chalybeous" (Tier: 1)', '"Teal" (Tier: 2)')),
      ).toBe(false);
    });

    it("is not searched without Energy Shield", () => {
      const item = boots.replace("Energy Shield: 183", "Armour: 183");

      expect(hasMana(item)).toBe(false);
    });
  });

  describe("an attribute of a ring", () => {
    const attributesOn = (text: string, valuableSelected = true) =>
      activeStats(parsed(text), valuableSelected)
        .filter(({ disabled }) => !disabled)
        .map(({ statRef }) => statRef)
        .filter((ref) =>
          /Strength|Dexterity|Intelligence|Attributes/.test(ref),
        );
    const PHANTOM = /\{ Suffix Modifier "of the Phantom"[^]*/;
    const ALL = `{ Suffix Modifier "of the Comet" (Tier: 1) }
+13(11-13) to all Attributes
`;
    const ring = RareGoldRing.rawText;

    it("is searched when one modifier of tier 1 gives it", () => {
      expect(attributesOn(ring)).toEqual(["+# total to Dexterity"]);
      expect(attributesOn(ring, false)).toEqual([]);
    });

    it.each([
      [
        "of a worse tier",
        ring.replace(
          '"of the Phantom" (Tier: 1)',
          '"of the Phantom" (Tier: 2)',
        ),
      ],
      ["from two modifiers", ring + ALL],
      ["from a modifier to all attributes", ring.replace(PHANTOM, ALL)],
      [
        "of an amulet",
        ring
          .replace("Item Class: Rings", "Item Class: Amulets")
          .replace("Gold Ring", "Gold Amulet"),
      ],
      [
        "of a magic ring",
        ring
          .replace(
            "Rarity: Rare\nFate Circle\nGold Ring",
            "Rarity: Magic\nAlpine Gold Ring of the Phantom",
          )
          .replace(
            /\{ Prefix Modifier "Rotund"[^]*(?=\{ Suffix Modifier "of the P)/,
            "",
          ),
      ],
    ])("stays off %s", (_, text) => {
      expect(parsed(text).unknownModifiers).toEqual([]);
      expect(attributesOn(text)).toEqual([]);
    });

    it("does not keep a ring's other modifiers of the best tier off", () => {
      const plain =
        ring.replace(
          /\{ Prefix Modifier "Alpine"[^]*(?=\{ Suffix Modifier "of the P)/,
          "",
        ) +
        `{ Suffix Modifier "of Euphoria" (Tier: 1) }
59(50-59)% increased Mana Regeneration Rate
`;

      expect(defaultSearch(parsed(plain), true).ticked).toEqual([
        "+# total to Dexterity",
        "#% increased Mana Regeneration Rate",
      ]);
    });
  });

  describe("the item rarity of the base", () => {
    const RARITY = "#% increased Rarity of Items found";
    const raritiesOn = (text: string, valuableSelected = true) =>
      activeStats(parsed(text), valuableSelected)
        .filter(({ statRef, disabled }) => statRef === RARITY && !disabled)
        .map(({ tag }) => tag)
        .toSorted();

    it("is searched with the rarity that a modifier of a rare adds", () => {
      expect(raritiesOn(RareGoldAmulet.rawText)).toEqual([
        "explicit",
        "implicit",
      ]);
      expect(raritiesOn(RareGoldAmulet.rawText, false)).toEqual([]);
    });

    it("stays off when no modifier adds to it, and on a magic item", () => {
      const withoutModifier = RareGoldAmulet.rawText.replace(
        /\{ Prefix Modifier "Collector's[^{]*/,
        "",
      );
      const magic = RareGoldAmulet.rawText
        .replace(
          "Rarity: Rare\nAgony Medallion\nGold Amulet",
          "Rarity: Magic\nCollector's Gold Amulet",
        )
        .replace(/\{ Prefix Modifier "Countess'[^]*/, "");

      expect(raritiesOn(withoutModifier)).toEqual([]);
      expect(raritiesOn(magic)).toEqual(["explicit"]);
    });
  });

  it("searches a rare without a valuable stat by its modifiers of the best tier", () => {
    const wand = parsed(
      RareWand.rawText.replace(/\{ Prefix Modifier "Electrifying[^{]*/, ""),
    );

    expect(defaultSearch(wand, true).ticked).toEqual([
      "# to maximum number of Elemental Infusions",
      "#% increased Freeze Buildup",
    ]);
    expect(defaultSearch(wand, false).ticked).toEqual([]);
  });

  it("searches a rare dagger by its Physical DPS, and not by its best modifiers", () => {
    const dagger = parsed(RareDagger.rawText);

    expect(defaultSearch(dagger, true).ticked).toEqual(["Physical DPS: #"]);
    expect(defaultSearch(dagger, false).ticked).toEqual(["Physical DPS: #"]);
  });

  it("does the same when the only filter on is the skill that the base grants", () => {
    const wand = parsed(
      WandRareItem.rawText.replace(
        /\{ Prefix Modifier "Malignant[^]*(?=\{ Suffix Modifier "of the Hearth)/,
        "",
      ),
    );

    expect(defaultSearch(wand, true).ticked).toEqual([
      "Grants Skill: Level # Chaos Bolt",
      "#% increased Mana Regeneration Rate",
      "#% increased Light Radius",
    ]);
  });

  it("leaves the stats of a veiled rare off", () => {
    const veiled = { ...parsed(HypnoticKnuckle.rawText), isVeiled: true };

    expect(tickedExplicits(veiled, true)).toEqual([]);
  });

  it("leaves a hidden filter off, such as the fractured copy of a valuable stat", () => {
    const fracturedCrit =
      HypnoticKnuckle.rawText.replace(
        "31(30-34)% increased Critical Damage Bonus",
        "31(30-34)% increased Critical Damage Bonus (fractured)",
      ) + "--------\nFractured Item\n";
    const stats = activeStats(parsed(fracturedCrit), true);
    const fractured = stats.filter((filter) => filter.tag === "fractured");

    expect(fractured.map((filter) => filter.statRef)).toEqual([CRIT_BONUS]);
    expect(fractured.map((filter) => filter.hidden)).toEqual([
      "filters.hide_for_crafting",
    ]);
    expect(fractured.map((filter) => filter.disabled)).toEqual([true]);
  });
});
