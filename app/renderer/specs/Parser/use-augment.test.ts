import { present } from "@specs/present";
import { beforeEach, describe, expect, it } from "vitest";
import { init, ITEM_BY_REF } from "@/assets/data";
import { ItemCategory, parseClipboard, type ParsedItem } from "@/parser";
import { buildEditorItems, useAugment } from "@/parser/augment-builder";
import { ModifierType, statSourcesTotal } from "@/parser/modifiers";
import { AppConfig } from "@/web/Config";
import type { PriceCheckWidget } from "@/web/overlay/widgets";
import { createPresets } from "@/web/price-check/filters/create-presets";
import {
  createTestCreateOptions,
  createTestItem,
  makeCalcStat,
} from "@specs/helper";
import { setupTests } from "@specs/vitest.setup";
import { ArmourHighValueRareItem, IncreasedEffectBoots } from "./items";

const DEFENCES = "#% increased Armour, Evasion and Energy Shield";

/** Puts the augment in the socket, as a click in the item editor does. */
function put(item: ParsedItem, refName: string, index: number) {
  const augment = present(ITEM_BY_REF("ITEM", refName)?.[0]);
  const [entry] = buildEditorItems([augment], present(item.category));
  const text = entry.displayString;
  useAugment(item, entry, index);
  expect(entry.displayString).toBe(text);
}

/** Returns the value of each stat that the augments give, by its modifier type and text. */
function augmentValues(item: ParsedItem) {
  return item.statsByType
    .filter(({ type }) =>
      [ModifierType.Augment, ModifierType.AddedAugment].includes(type),
    )
    .map(({ type, stat, sources }) => [
      type,
      stat.ref,
      statSourcesTotal(sources)?.value,
    ]);
}

function parsed(text: string): ParsedItem {
  return parseClipboard(text)._unsafeUnwrap();
}

/** Returns an item with empty sockets and an explicit increase to the effect of its augments. */
function itemThatIncreases(
  ref: string,
  percent: number,
  category: ItemCategory,
): ParsedItem {
  const increase = makeCalcStat(ref, percent);
  return {
    ...createTestItem(),
    category,
    augmentSockets: { empty: 2, current: 2, normal: 2, augments: [null, null] },
    statsByType: [increase],
    newMods: [increase.sources[0].modifier],
  };
}

describe("an augment put in a socket of an item that increases its effect", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("keeps the properties of the item when the same rune replaces one", () => {
    const item = parsed(IncreasedEffectBoots.rawText);

    put(item, "Greater Iron Rune", 0);

    expect(augmentValues(item)).toEqual([
      [ModifierType.AddedAugment, DEFENCES, 28],
      [ModifierType.Augment, DEFENCES, 28],
    ]);
    expect(item.armourAR).toBeCloseTo(391);
    expect(item.armourEV).toBeCloseTo(355);
  });

  it("gives the item the increased values of another rune", () => {
    const item = parsed(IncreasedEffectBoots.rawText);

    put(item, "Desert Rune", 1);

    expect(augmentValues(item)).toEqual([
      [ModifierType.Augment, DEFENCES, 28],
      [ModifierType.AddedAugment, "#% to Fire Resistance", 22],
    ]);
  });

  it("searches for the increased value", () => {
    const item = parsed(IncreasedEffectBoots.rawText);
    put(item, "Desert Rune", 1);

    const { presets } = createPresets(item, createTestCreateOptions());
    const rolls = presets
      .flatMap(({ stats }) => stats)
      .filter(({ editorAdded }) => editorAdded)
      .map(({ statRef, roll }) => [statRef, roll?.value]);

    // The boots have 38% to Cold Resistance
    expect(rolls).toEqual([["#% total Elemental Resistance", 38 + 22]]);
  });

  it("gives the plain values to an item without an increase", () => {
    const item = parsed(ArmourHighValueRareItem.rawText);

    put(item, "Desert Rune", 0);

    expect(augmentValues(item)).toEqual([
      [ModifierType.AddedAugment, "#% to Fire Resistance", 14],
      [ModifierType.Augment, DEFENCES, 36],
    ]);
  });

  it("increases only the augments that the stat names", () => {
    const item = itemThatIncreases(
      "#% increased effect of Socketed Soul Cores",
      100,
      ItemCategory.BodyArmour,
    );

    put(item, "Desert Rune", 0);
    put(item, "Soul Core of Citaqualotl", 1);

    expect(augmentValues(item)).toEqual([
      [ModifierType.AddedAugment, "#% to Fire Resistance", 14],
      [ModifierType.AddedAugment, "#% to all Elemental Resistances", 12],
    ]);
  });

  it("increases each value of each line, with its decimals", () => {
    const item = itemThatIncreases(
      "#% increased effect of Socketed Augment Items",
      55,
      ItemCategory.Helmet,
    );

    put(item, "Legacy of Erian's Cobble", 0);

    expect(augmentValues(item).map(([, , value]) => value)).toEqual([
      46, 15, 15, 15, 15, 7, 7, 4.65,
    ]);
  });

  it("applies the increase that a rune gives to the other runes", () => {
    const item = createTestItem();
    item.category = ItemCategory.Wand;
    item.augmentSockets = {
      empty: 2,
      current: 2,
      normal: 1,
      augments: [null, null],
    };

    put(item, "Perfect Iron Rune", 0);
    put(item, "Legacy of Runeseeker's Call", 1);

    expect(augmentValues(item)).toEqual([
      [ModifierType.AddedAugment, "#% increased Spell Damage", 99],
      [ModifierType.AddedAugment, "#% increased effect of Socketed Runes", 65],
    ]);
  });

  it("increases the saved augments that fill the empty sockets", () => {
    present(AppConfig<PriceCheckWidget>("price-check")).savedAugments = {
      [ItemCategory.Boots]: ["Greater Iron Rune", "Greater Iron Rune"],
    };
    const line = "56% increased Armour, Evasion and Energy Shield (rune)\n";
    expect(IncreasedEffectBoots.rawText).toContain(line);

    const item = parsed(
      IncreasedEffectBoots.rawText.replace(`${line}--------\n`, ""),
    );

    expect(augmentValues(item)).toEqual([
      [ModifierType.AddedAugment, DEFENCES, 56],
    ]);
  });
});
