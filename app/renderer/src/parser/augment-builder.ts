import {
  AugmentLineData,
  BaseType,
  ITEM_BY_REF,
  type Stat,
  STAT_BY_MATCH_STR,
} from "@/assets/data";
import {
  effectIncreases,
  increasedValues,
  increaseFor,
  increaseOfStat,
} from "./augment-effect";
import { ARMOUR, ItemCategory, MARTIAL_WEAPON } from "./meta";
import { parseStatsFromMod, replaceHashWithValues } from "./Parser";
import { EditorItem, ParsedItem } from "./ParsedItem";
import {
  INTERNAL_AUGMENT_TYPES,
  ModifierType,
  sumStatsByModType,
} from "./modifiers";
import { recalculateItemProperties } from "./calc-base";
import { parserSettings } from "./settings";

export function selectAugmentEffectByItemCategory(
  category: ItemCategory,
  rune: BaseType["augment"],
): AugmentLineData[] | undefined {
  if (!rune) return;

  return rune.filter((rune) => rune.categories.includes(category));
}

export function buildEditorItems(
  augments: BaseType[],
  category: ItemCategory,
  existing?: true,
): EditorItem[] {
  return augments
    .map((augment) => {
      const effect = selectAugmentEffectByItemCategory(
        category,
        augment.augment,
      );
      if (!effect || !effect.length) return undefined;
      return buildEditorItem(augment, effect, existing);
    })
    .filter((augment) => augment !== undefined);
}

/** Returns the values of each effect line. The lines take them in order, and one without a number has one too. */
export function effectValues(lines: AugmentLineData[]): number[][] {
  let next = 0;
  return lines.map(({ string, values }) => {
    const start = next;
    const numbers = string.match(/#/g) ?? [];
    next += Math.max(1, numbers.length);
    return numbers.map((_, index) => values[start + index] ?? 0);
  });
}

/** Writes each effect line with its own values, increased by the percent. */
function effectText(lines: AugmentLineData[], percent = 0): string {
  const own = effectValues(lines);
  return lines
    .map((line, index) => {
      const values = percent
        ? increasedValues(own[index], percent, line.string, statOfLine(line))
        : own[index];
      return replaceHashWithValues(line.string, values);
    })
    .join("\n");
}

export function statOfLine(line: AugmentLineData): Stat | undefined {
  return STAT_BY_MATCH_STR(line.string)[0]?.stat;
}

/** Returns the increases that an augment gives to the effect of the augments beside it. */
function increasesOf({ stats }: EditorItem) {
  const values = effectValues(stats);
  return stats.flatMap((line, index) => {
    const ref = statOfLine(line)?.ref;
    return ref ? increaseOfStat(ref, values[index][0] ?? 0) : [];
  });
}

function buildEditorItem(
  augment: BaseType,
  stats: AugmentLineData[],
  existing?: true,
): EditorItem {
  return {
    existing,
    name: augment.name,
    refName: augment.refName,
    icon: augment.icon,
    displayString: effectText(stats),
    stats,
    baseItem: augment,
    socketBound: stats.some((line) => line.socketBound),
  };
}

export function getSavedAugments(item: ParsedItem): Array<BaseType | null> {
  if (!item.augmentSockets) return [];
  const lookup = parserSettings().savedAugments;

  let refNames: Array<string | null> = [];
  const savedForCategory = item.category ? lookup[item.category] : undefined;
  if (savedForCategory?.length) {
    refNames = savedForCategory;
  } else if (
    item.category &&
    MARTIAL_WEAPON.has(item.category) &&
    lookup.martialWeapon?.length
  ) {
    refNames = lookup.martialWeapon;
  } else if (
    (item.category === ItemCategory.Wand ||
      item.category === ItemCategory.Staff) &&
    lookup.casterWeapon?.length
  ) {
    refNames = lookup.casterWeapon;
  } else if (
    item.category &&
    ARMOUR.has(item.category) &&
    lookup.armour?.length
  ) {
    refNames = lookup.armour;
  } else if (lookup.all?.length) {
    refNames = lookup.all;
  }

  const bases = refNames.map((refName) => {
    if (!refName) return null;
    return ITEM_BY_REF("ITEM", refName)?.at(0) ?? null;
  });

  return bases;
}

export function useAugment(
  item: ParsedItem,
  augment: EditorItem,
  index: number,
) {
  if (!item.augmentSockets || item.augmentSockets.augments.length < index) {
    throw new Error("Augment index out of bounds");
  }

  // deep copy
  const oldItem = JSON.parse(JSON.stringify(item)) as ParsedItem;

  // remove old augment stats from item
  item.newMods = item.newMods.filter(
    (mod) => !INTERNAL_AUGMENT_TYPES.has(mod.info.type),
  );
  item.statsByType = item.statsByType.filter(
    (stat) => !INTERNAL_AUGMENT_TYPES.has(stat.type),
  );

  // add augment
  item.augmentSockets.augments[index] = augment;
  const augments = item.augmentSockets.augments.filter((one) => one !== null);
  const increases = [
    ...effectIncreases(item.statsByType),
    ...augments.flatMap(increasesOf),
  ];
  // add augment stat to item
  for (const thisAugment of augments) {
    const percent = increaseFor(increases, thisAugment.baseItem.tags);
    const modInfo = {
      // need to keep pre-existing ones marked as non-added
      type: thisAugment.existing
        ? ModifierType.Augment
        : ModifierType.AddedAugment,
      tags: [],
    };
    parseStatsFromMod(
      effectText(thisAugment.stats, percent).split("\n"),
      item,
      {
        info: modInfo,
        stats: [],
      },
      thisAugment.existing ? undefined : thisAugment.baseItem,
    );
  }
  item.statsByType = sumStatsByModType(item.newMods);

  recalculateItemProperties(item, oldItem);
}
