import { beforeEach, describe, expect, it } from "vitest";
import {
  init,
  ITEM_BY_REF,
  ITEMS_ITERATOR,
  type BaseType,
} from "@/assets/data";
import { ItemCategory, parseClipboard, type ParsedItem } from "@/parser";
import {
  effectValues,
  selectAugmentEffectByItemCategory,
} from "@/parser/augment-builder";
import { findAugments } from "@/parser/augment-search";
import { MOST_SOCKETS } from "@/parser/item-text-limits";
import { ModifierType, sumStatsByModType } from "@/parser/modifiers";
import { parseStatsFromMod, replaceHashWithValues } from "@/parser/Parser";
import { createTestItem, makeCalcStat } from "@specs/helper";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { ArmourHighValueRareItem } from "./items";

// Pairs whose stat line another augment writes the same way, so the item text does not tell them apart
const SAME_TEXT = [
  {
    // Both write "150 to Accuracy Rating" on every martial weapon
    augment: "Soul Core of Vizoma",
    foundAs: "Perfect Vision Rune",
    categories: [
      ItemCategory.Bow,
      ItemCategory.Claw,
      ItemCategory.Crossbow,
      ItemCategory.Dagger,
      ItemCategory.Flail,
      ItemCategory.OneHandedAxe,
      ItemCategory.OneHandedMace,
      ItemCategory.OneHandedSword,
      ItemCategory.Spear,
      ItemCategory.Talisman,
      ItemCategory.TwoHandedAxe,
      ItemCategory.TwoHandedMace,
      ItemCategory.TwoHandedSword,
      ItemCategory.Warstaff,
    ],
  },
  {
    // Both write "20% increased Critical Hit Chance for Spells"
    augment: "Vision Rune",
    foundAs: "Soul Core of Vizoma",
    categories: [ItemCategory.Staff, ItemCategory.Wand],
  },
];

const COBBLE = "Legacy of Erian's Cobble";
const FLOW = "Quipolatl's Soul Core of Flow";

/** Returns the stat lines that an augment gives to an item of the category, each with the values of one copy. */
function statLines(augment: BaseType, category: ItemCategory) {
  const lines =
    selectAugmentEffectByItemCategory(category, augment.augment) ?? [];
  const values = effectValues(lines);
  return lines
    .map(({ string: text, tradeId }, index) => ({
      text,
      isStat: !!tradeId && !text.startsWith("Bonded"),
      values: values[index],
    }))
    .filter(({ isStat }) => isStat);
}

/** Returns each augment of the item data with each category that it gives stats to. */
function augmentPairs() {
  return [...ITEMS_ITERATOR('"augment"')].flatMap((augment) =>
    Object.values(ItemCategory)
      .map((category) => ({
        augment,
        category,
        lines: statLines(augment, category),
      }))
      .filter(({ lines }) => lines.length),
  );
}

/** Returns the names of the augments found in the stat lines of an item with the most sockets that the parser counts. */
function found(lines: string[], category: ItemCategory): string[] {
  const item: ParsedItem = {
    ...createTestItem(),
    augmentSockets: {
      empty: 0,
      current: MOST_SOCKETS,
      normal: 1,
      augments: [],
    },
  };
  parseStatsFromMod(lines, item, {
    info: { type: ModifierType.Augment, tags: [] },
    stats: [],
  });
  expect(item.unknownModifiers).toEqual([]);
  const stats = sumStatsByModType(item.newMods);
  return findAugments(stats, { ...item, category }).map((a) => a.refName);
}

/** Returns the stat lines of the placed augments, with one line for a stat that several of them give. */
function linesOf(placed: string[], category: ItemCategory): string[] {
  const totals = new Map<string, number[]>();
  for (const refName of placed) {
    const augment = present(ITEM_BY_REF("ITEM", refName))[0];
    for (const { text, values } of statLines(augment, category)) {
      const before = totals.get(text);
      const sum = values.map((value, index) => value + (before?.[index] ?? 0));
      totals.set(text, sum);
    }
  }
  return [...totals].flatMap(([text, values]) =>
    replaceHashWithValues(text, values).split("\n"),
  );
}

/** Returns the augments in the sockets of a rare item on the base with the stat lines. */
function augmentsInText(base: string, sockets: number, lines: string[]) {
  const text = ArmourHighValueRareItem.rawText
    .replace("Soldier Cuirass", base)
    .replace("Sockets: S S S", `Sockets: ${"S ".repeat(sockets)}`)
    .replace(
      "54% increased Armour, Evasion and Energy Shield (rune)",
      lines.map((line) => `${line} (rune)`).join("\n"),
    );
  const { augmentSockets } = parseClipboard(text)._unsafeUnwrap();
  return present(augmentSockets).augments.map((a) => a?.refName ?? null);
}

describe("findAugments", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("finds every augment of the item data on each category it fits", () => {
    const pairs = augmentPairs();

    const others = pairs.flatMap(({ augment: { refName }, category }) => {
      const names = found(linesOf([refName], category), category);
      return names.length === 1 && names[0] === refName
        ? []
        : [`${refName} on ${category}: ${names.join(", ")}`];
    });

    expect(pairs.length).toBeGreaterThan(2_000);
    expect(others.toSorted()).toEqual(
      SAME_TEXT.flatMap(({ augment, foundAs, categories }) =>
        categories.map((category) => `${augment} on ${category}: ${foundAs}`),
      ).toSorted(),
    );
  });

  it("finds two and three copies of every augment with several stats", () => {
    const several = augmentPairs().filter(
      ({ lines }) =>
        lines.length > 1 && lines.some(({ values }) => values.length),
    );
    const cases = several.flatMap(({ augment: { refName }, category }) =>
      [2, 3].map((copies) => ({
        category,
        placed: Array<string>(copies).fill(refName),
      })),
    );

    expect(several.map(({ augment }) => augment.refName)).toContain(COBBLE);
    expect(
      cases.map(({ placed, category }) =>
        found(linesOf(placed, category), category),
      ),
    ).toEqual(cases.map(({ placed }) => placed));
  });

  it("finds augments with the text of two and three copies of every augment with one stat", () => {
    const cases = augmentPairs()
      .filter(({ lines }) => lines.length === 1 && lines[0].values.length)
      .flatMap(({ augment: { refName }, category }) =>
        [2, 3].map((copies) => ({
          category,
          placed: Array<string>(copies).fill(refName),
        })),
      );

    // Fewer augments can have the text of the copies, as one Greater Adept Rune has that of two lesser ones
    const others = cases.filter(({ category, placed }) => {
      const lines = linesOf(placed, category);
      const names = found(lines, category);
      return (
        names.length > placed.length ||
        linesOf(names, category).join() !== lines.join()
      );
    });

    expect(cases.length).toBeGreaterThan(4_000);
    expect(others).toEqual([]);
  });

  it.each([
    ["Perfect Storm Rune", 2],
    ["Perfect Storm Rune", 3],
    ["Perfect Glacial Rune", 2],
    ["Perfect Glacial Rune", 3],
    ["Perfect Desert Rune", 2],
    ["Perfect Desert Rune", 3],
    ["Perfect Inspiration Rune", 2],
    ["Perfect Inspiration Rune", 3],
  ])(
    "finds the copies of a %s in the text of a bow with %d",
    (rune, copies) => {
      const placed = Array<string>(copies).fill(rune);
      const lines = linesOf(placed, ItemCategory.Bow);

      expect(augmentsInText("Obliterator Bow", copies, lines)).toEqual(placed);
    },
  );

  it.each([
    ["Adds 27 to 45 Cold Damage", Array(3).fill("Greater Glacial Rune")],
    [
      "Adds 32 to 40 Cold Damage",
      ["Perfect Glacial Rune", "Perfect Glacial Rune", null],
    ],
    [
      "Adds 35 to 45 Cold Damage",
      ["Perfect Glacial Rune", "Perfect Glacial Rune", "Lesser Glacial Rune"],
    ],
  ])("reads both numbers of %s", (line, expected) => {
    expect(augmentsInText("Obliterator Bow", 3, [line])).toEqual(expected);
  });

  it("can tell every augment with several stats by a stat of its own", () => {
    const pairs = augmentPairs();
    const givers = new Map<string, number>();
    const keyOf = (category: ItemCategory, text: string) =>
      `${category}: ${text}`;
    for (const { category, lines } of pairs) {
      for (const { text } of lines) {
        const key = keyOf(category, text);
        givers.set(key, (givers.get(key) ?? 0) + 1);
      }
    }

    const without = pairs.filter(
      ({ category, lines }) =>
        lines.length > 1 &&
        lines.every(({ text }) => givers.get(keyOf(category, text)) !== 1),
    );

    expect(without.map(({ augment }) => augment.refName)).toEqual([]);
  });

  it("finds one Erian's Cobble and the runes that add to its stats", () => {
    expect(
      augmentsInText("Decorated Helm", 4, [
        "+30 to Accuracy Rating",
        "+40 to maximum Life",
        "+40 to maximum Mana",
        "10% increased Rarity of Items found",
        "10% increased Critical Hit Chance",
        "+5 to all Attributes",
        "+5% to all Elemental Resistances",
        "3 Life Regeneration per second",
      ]),
    ).toEqual([COBBLE, "Lesser Body Rune", "Mind Rune", null]);
  });

  it("finds three augments, two of which add to one stat", () => {
    expect(
      augmentsInText("Decorated Helm", 4, [
        "Every Rage also grants 1% increased Armour",
        "Every Rage also grants 2% increased Stun Threshold",
        "Gain 3 Rage on Melee Hit",
        "8% increased Skill Effect Duration",
        "8% increased Cooldown Recovery Rate",
      ]),
    ).toEqual([
      "Legacy of Horns of Brynden",
      "Legacy of Wings of Caelyn",
      "Legacy of Wings of Caelyn",
      FLOW,
    ]);
  });

  it("finds an augment by a stat of its own without its other lines", () => {
    const lines = ["8% increased Skill Effect Duration"];

    expect(found(lines, ItemCategory.Helmet)).toEqual([FLOW]);
  });

  it.each([
    ["give a stat in opposite directions", ["Idol of the Martyr", "Fox Idol"]],
    [
      "share the number of one whose own stat has none",
      ["Legacy of Ezomyte Peak", "Bear Idol"],
    ],
    [
      "add to such a number twice",
      [COBBLE, "Rune of Consistency", "Rune of Consistency"],
    ],
    ["are the same", ["Greater Iron Rune", "Greater Iron Rune"]],
  ])("finds augments that %s", (_, placed) => {
    const [category] = Object.values(ItemCategory).filter((category) =>
      placed.every(
        (refName) =>
          statLines(present(ITEM_BY_REF("ITEM", refName))[0], category).length,
      ),
    );

    expect(found(linesOf(placed, category), category)).toEqual(placed);
  });

  it.each([
    ["only a stat that others give too is there", ["Gain 1 Rage on Melee Hit"]],
    [
      "no number of copies fits",
      [
        "12% increased Skill Effect Duration",
        "12% increased Cooldown Recovery Rate",
      ],
    ],
    [
      "its stats show different numbers of copies",
      [
        "8% increased Skill Effect Duration",
        "16% increased Cooldown Recovery Rate",
      ],
    ],
    [
      "there are too many copies",
      [
        "88% increased Skill Effect Duration",
        "88% increased Cooldown Recovery Rate",
      ],
    ],
    [
      "its values are negative",
      ["8% reduced Skill Effect Duration", "8% reduced Cooldown Recovery Rate"],
    ],
    ["it is for another category", ["+45 to maximum Mana"]],
  ])("finds no augment when %s", (_, lines) => {
    expect(found(lines, ItemCategory.Helmet)).toEqual([]);
  });

  it("finds no augment for a stat that no augment has", () => {
    const ref = "#% increased Light Radius";
    const stats = [makeCalcStat(ref, 15, ModifierType.Augment)];
    const item = { ...createTestItem(), category: ItemCategory.Helmet };
    const augmentSockets = { empty: 0, current: 1, normal: 1, augments: [] };

    expect(findAugments(stats, { ...item, augmentSockets })).toEqual([]);
  });
});
