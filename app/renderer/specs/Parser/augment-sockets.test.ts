import { beforeEach, describe, expect, it } from "vitest";
import { init, ITEMS_ITERATOR } from "@/assets/data";
import { ItemCategory, parseClipboard, type ParsedItem } from "@/parser";
import { buildEditorItems } from "@/parser/augment-builder";
import { ModifierType, sumStatsByModType } from "@/parser/modifiers";
import type { EditorItem } from "@/parser/ParsedItem";
import { __testExports, parseStatsFromMod } from "@/parser/Parser";
import { createTestItem, makeCalcStat } from "@specs/helper";
import { setupTests } from "@specs/vitest.setup";
import {
  ArmourHighValueRareItem,
  IncreasedEffectBoots,
  RuneseekersCall,
} from "./items";

/** A stat of the augments, with both numbers of a range, or no value when its text has no number. */
type Stat = [ref: string, value?: number | [from: number, to: number]];

/** Returns an item with the augment stats and explicit stats, after the parser looked for its augments. */
function itemWith(
  stats: Stat[],
  sockets: { current: number; normal: number },
  props: Partial<ParsedItem>,
  explicit: Array<[ref: string, value: number]> = [],
): ParsedItem {
  const statsByType = stats.map(([ref, value]) => {
    const [from, to = from] = Array.isArray(value) ? value : [value ?? 1];
    const calc = makeCalcStat(ref, (from + to) / 2, ModifierType.Augment);
    if (Array.isArray(value)) calc.sources[0].stat.numbers = value;
    if (value === undefined) calc.sources[0].contributes = undefined;
    return calc;
  });
  const item: ParsedItem = {
    ...createTestItem(),
    augmentSockets: { ...sockets, empty: 0, augments: [] },
    statsByType: [
      ...statsByType,
      ...explicit.map(([ref, value]) => makeCalcStat(ref, value)),
    ],
    newMods: [
      {
        info: { type: ModifierType.Augment, tags: [] },
        stats: statsByType.map(({ sources }) => sources[0].stat),
      },
    ],
    ...props,
  };
  __testExports.applyAugmentSockets(item);
  return item;
}

function sockets(item: ParsedItem) {
  return {
    empty: item.augmentSockets?.empty,
    current: item.augmentSockets?.current,
    augments: item.augmentSockets?.augments.map((a) => a?.refName ?? null),
  };
}

/** Returns the effect of each augment in the data on each kind of item it fits. */
function effectsInData() {
  return [...ITEMS_ITERATOR('"craftable": {"category": "SoulCore"}')].flatMap(
    (augment) => {
      const categories = augment.augment?.map((line) => line.categories[0]);
      return [...new Set(categories)].map((category) => ({
        category,
        effect: buildEditorItems([augment], category)[0],
      }));
    },
  );
}

/** Returns an item whose only augment lines are the text. */
function itemWithText(text: string, category: ItemCategory): ParsedItem {
  const item: ParsedItem = {
    ...createTestItem(),
    category,
    augmentSockets: { empty: 0, current: 2, normal: 2, augments: [] },
  };
  const info = { type: ModifierType.Augment, tags: [] };
  parseStatsFromMod(text.split("\n"), item, { info, stats: [] });
  item.statsByType = sumStatsByModType(item.newMods);
  return item;
}

/** Returns whether the stats of the item are those that the data gives the augment. */
function hasStatsOf(item: ParsedItem, { stats }: EditorItem): boolean {
  const ids = item.statsByType.map(({ stat }) => stat.trade.ids?.rune?.[0]);
  return (
    ids.length === stats.length &&
    stats.every(({ tradeId }) => tradeId && ids.includes(tradeId[0]))
  );
}

describe("the augments in the sockets of an item", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it.each<[string, Stat, ItemCategory, number, string]>([
    [
      "the highest of its tiers",
      ["#% increased Spell Damage", 180],
      ItemCategory.Staff,
      3,
      "Perfect Iron Rune",
    ],
    [
      "a range that starts at 1",
      ["Adds # to # Lightning Damage", [2, 80]],
      ItemCategory.Bow,
      2,
      "Perfect Storm Rune",
    ],
    [
      "a stat that it reduces",
      ["#% increased Slowing Potency of Debuffs on You", -30],
      ItemCategory.Boots,
      2,
      "Soul Core of Quipolatl",
    ],
  ])(
    "finds an augment in every socket for %s",
    (_name, stat, category, count, refName) => {
      const item = itemWith(
        [stat],
        { current: count, normal: 1 },
        { category },
      );

      expect(sockets(item)).toEqual({
        empty: 0,
        current: count,
        augments: Array(count).fill(refName),
      });
    },
  );

  it.each([
    ["an item", { current: 2, normal: 2 }, false, []],
    ["an item that can get one more", { current: 2, normal: 3 }, false, [null]],
    ["a corrupted item", { current: 2, normal: 3 }, true, []],
    [
      "an item with one more than its base",
      { current: 3, normal: 2 },
      false,
      ["Soul Core of Vizoma"],
    ],
    [
      "a corrupted item with two more than its base",
      { current: 4, normal: 2 },
      true,
      ["Perfect Inspiration Rune", "Perfect Inspiration Rune"],
    ],
  ])(
    "finds no more augments than the sockets of %s",
    (_name, counts, isCorrupted, others) => {
      const item = itemWith(
        [
          ["#% increased Spell Damage", 120],
          ["#% increased Mana Regeneration Rate", 70],
          ["#% increased Critical Hit Chance for Spells", 20],
        ],
        counts,
        { category: ItemCategory.Staff, isCorrupted },
      );

      expect(sockets(item)).toEqual({
        empty: others.filter((other) => other === null).length,
        current: counts.current,
        augments: ["Perfect Iron Rune", "Perfect Iron Rune", ...others],
      });
    },
  );

  it.each<[string, Stat[], ItemCategory, string[]]>([
    [
      "two of an augment with three stats",
      [
        ["# to Armour", 60],
        ["# to Evasion Rating", 60],
        ["# to maximum Energy Shield", 20],
      ],
      ItemCategory.BodyArmour,
      ["Rune of Foundations", "Rune of Foundations"],
    ],
    [
      "an augment with a range and another stat",
      [
        ["#% increased Flammability Magnitude", 100],
        ["Adds # to # Fire damage to Attacks", [23, 34]],
      ],
      ItemCategory.Warstaff,
      ["Legacy of The Sentry"],
    ],
    [
      "an augment with a value for wands",
      [["# to maximum Mana", 60]],
      ItemCategory.Wand,
      ["Mind Rune"],
    ],
    [
      "the same augment with a value for armour",
      [["# to maximum Mana", 30]],
      ItemCategory.Helmet,
      ["Mind Rune"],
    ],
  ])("finds %s", (_name, stats, category, refNames) => {
    const item = itemWith(stats, { current: 4, normal: 1 }, { category });

    expect(sockets(item).augments?.filter((name) => name !== null)).toEqual(
      refNames,
    );
  });

  it("finds each augment in the data from its text", () => {
    const missed: string[] = [];
    let found = 0;
    for (const { effect, category } of effectsInData()) {
      const item = itemWithText(effect.displayString, category);
      if (!hasStatsOf(item, effect)) continue;
      __testExports.applyAugmentSockets(item);
      const texts =
        item.augmentSockets?.augments.map((a) => a?.displayString) ?? [];
      // Another augment can have the same text
      if (texts[0] === effect.displayString && !texts[1]) found += 1;
      else missed.push(`${effect.refName} on ${category}`);
    }

    expect(missed).toEqual([]);
    expect(found).toBeGreaterThan(450);
  });

  it.each<[string, Stat[], ItemCategory]>([
    ["with one stat", [["#% increased Spell Damage", 180]], ItemCategory.Staff],
    [
      "with several stats",
      [
        ["#% increased Skill Effect Duration", 24],
        ["#% increased Cooldown Recovery Rate", 24],
      ],
      ItemCategory.Helmet,
    ],
  ])(
    "finds no augments %s that together need more sockets than the item has",
    (_name, stats, category) => {
      const counts = { current: 2, normal: 2 };

      expect(sockets(itemWith(stats, counts, { category })).augments).toEqual([
        null,
        null,
      ]);
    },
  );

  it("leaves the augments of one stat only the sockets that the others do not take", () => {
    const item = itemWith(
      [
        ["#% increased Skill Effect Duration", 8],
        ["#% increased Cooldown Recovery Rate", 8],
        ["#% to Lightning Resistance", 44],
      ],
      { current: 2, normal: 1 },
      { category: ItemCategory.Helmet },
    );

    // Two Perfect Storm Runes give the 44%, and one socket is left
    expect(sockets(item).augments).toEqual([
      "Quipolatl's Soul Core of Flow",
      null,
    ]);
  });
});

const ALL = "#% increased effect of Socketed Augment Items";
const RUNES = "#% increased effect of Socketed Runes";
const SOUL_CORES = "#% increased effect of Socketed Soul Cores";

function augmentsOf(text: string) {
  return sockets(parseClipboard(text)._unsafeUnwrap()).augments;
}

// Only the first three tests read text copied from the game. The values of the others are made from the item data.
describe("the augments of an item that increases their effect", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("finds two runes whose increased values the game rounds down", () => {
    expect(augmentsOf(IncreasedEffectBoots.rawText)).toEqual([
      "Greater Iron Rune",
      "Greater Iron Rune",
    ]);
  });

  it("finds the runes of a unique that increases only their effect", () => {
    expect(augmentsOf(RuneseekersCall.rawText)).toEqual([
      "Hedgewitch Assandra's Rune of Wisdom",
      "Perfect Vision Rune",
      "Fenumus' Rune of Agony",
      "Thane Girt's Rune of Wildness",
      null,
    ]);
  });

  it("leaves the item data as it was for the next item", () => {
    const augments = () => [...ITEMS_ITERATOR('"augment"')];
    const before = structuredClone(augments());

    const first = augmentsOf(IncreasedEffectBoots.rawText);
    const second = augmentsOf(IncreasedEffectBoots.rawText);
    const plain = augmentsOf(ArmourHighValueRareItem.rawText);

    expect(second).toEqual(first);
    expect(plain).toEqual(Array(3).fill("Greater Iron Rune"));
    expect(augments()).toEqual(before);
  });

  // One Soul Core of Citaqualotl gives 6% to all Elemental Resistances and one Desert Rune 14% to Fire Resistance
  it.each<[string, Array<[string, number]>, number, number]>([
    ["every augment", [[ALL, 100]], 12, 28],
    ["runes", [[RUNES, 100]], 6, 28],
    ["soul cores", [[SOUL_CORES, 100]], 12, 14],
    [
      "runes and every augment",
      [
        [ALL, 50],
        [RUNES, 25],
      ],
      9,
      24,
    ],
  ])(
    "increases the values of %s only",
    (_name, explicit, soulCoreValue, runeValue) => {
      const item = itemWith(
        [
          ["#% to all Elemental Resistances", soulCoreValue],
          ["#% to Fire Resistance", runeValue],
        ],
        { current: 2, normal: 2 },
        { category: ItemCategory.BodyArmour },
        explicit,
      );

      expect(sockets(item).augments).toEqual([
        "Soul Core of Citaqualotl",
        "Desert Rune",
      ]);
    },
  );

  it.each<[string, Stat[], number, ItemCategory, string[]]>([
    [
      "a range, each end rounded down",
      [["Adds # to # Lightning Damage", [1, 48]]],
      60,
      ItemCategory.Bow,
      ["Greater Storm Rune"],
    ],
    [
      "a range that two of them give, each end of each rounded down",
      [["Adds # to # Cold Damage", [26, 44]]],
      50,
      ItemCategory.Bow,
      ["Greater Glacial Rune", "Greater Glacial Rune"],
    ],
    [
      "a stat that they reduce, rounded towards zero",
      [["#% increased Slowing Potency of Debuffs on You", -44]],
      50,
      ItemCategory.Boots,
      ["Soul Core of Quipolatl", "Soul Core of Quipolatl"],
    ],
    [
      "a small stat that they reduce",
      [["# to Spirit per 2 Levels", -2]],
      100,
      ItemCategory.BodyArmour,
      ["Rune of the Blossom"],
    ],
    [
      "several stats, one with decimals",
      [
        ["# to Accuracy Rating", 46],
        ["# to maximum Life", 15],
        ["# to maximum Mana", 15],
        ["#% increased Rarity of Items found", 15],
        ["#% increased Critical Hit Chance", 15],
        ["# to all Attributes", 7],
        ["#% to all Elemental Resistances", 7],
        ["# Life Regeneration per second", 4.7],
      ],
      55,
      ItemCategory.Helmet,
      ["Legacy of Erian's Cobble"],
    ],
    [
      "one stat with decimals, shown as 10.9 for 10.85",
      [["Leeches #% of Physical Damage as Life", 10.9]],
      55,
      ItemCategory.Bow,
      ["Greater Body Rune"],
    ],
    [
      "a text without a number, which has the value 1",
      [["Can roll Decay modifiers", 1]],
      100,
      ItemCategory.Gloves,
      ["Katla's Gloom"],
    ],
  ])("finds the augments of %s", (_name, stats, percent, category, names) => {
    const item = itemWith(stats, { current: 2, normal: 1 }, { category }, [
      [ALL, percent],
    ]);

    expect(sockets(item).augments?.filter((name) => name !== null)).toEqual(
      names,
    );
  });

  it("takes the increased values of one augment out of a stat that another gives too", () => {
    const item = itemWith(
      [
        ["# to Accuracy Rating", 45],
        ["# to maximum Life", 60],
        ["# to maximum Mana", 60],
        ["#% increased Rarity of Items found", 15],
        ["#% increased Critical Hit Chance", 15],
        ["# to all Attributes", 7],
        ["#% to all Elemental Resistances", 7],
        ["# Life Regeneration per second", 4.5],
      ],
      { current: 4, normal: 1 },
      { category: ItemCategory.Helmet },
      [[ALL, 50]],
    );

    expect(sockets(item).augments).toEqual([
      "Legacy of Erian's Cobble",
      "Lesser Body Rune",
      "Mind Rune",
      null,
    ]);
  });

  it("applies the increase that a rune gives to the other runes", () => {
    const item = itemWith(
      [
        [RUNES, 65],
        ["#% increased Spell Damage", 99],
      ],
      { current: 2, normal: 1 },
      { category: ItemCategory.Wand },
    );

    expect(sockets(item).augments).toEqual([
      "Legacy of Runeseeker's Call",
      "Perfect Iron Rune",
    ]);
  });

  it.each([
    ["an item", { current: 2, normal: 2 }, false, []],
    ["an item that can get one more", { current: 2, normal: 3 }, false, [null]],
    ["a corrupted item", { current: 2, normal: 3 }, true, []],
    ["an item with an extra one", { current: 3, normal: 2 }, false, [null]],
  ])("counts the sockets of %s", (_name, counts, isCorrupted, empty) => {
    const item = itemWith(
      [["#% increased Armour, Evasion and Energy Shield", 48]],
      counts,
      { category: ItemCategory.BodyArmour, isCorrupted },
      [[ALL, 50]],
    );

    expect(sockets(item)).toEqual({
      empty: empty.length,
      current: counts.current,
      augments: ["Iron Rune", "Iron Rune", ...empty],
    });
  });
});
