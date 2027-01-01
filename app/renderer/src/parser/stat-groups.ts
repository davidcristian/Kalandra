import type { Stat, StatGroup, StatMatch } from "@/assets/data";
import { ARMOUR, ItemCategory, WEAPON } from "./meta";
import { ModifierType } from "./modifiers";
import type { ItemRarity } from "./ParsedItem";

/** What a stat group tests to pick the stat of an item's line. */
export interface StatLineItem {
  category?: ItemCategory;
  rarity?: ItemRarity;
  refName?: string;
  /** The name in the modifier's header, when it has one. */
  modName?: string;
}

function isCategory(expected: string, item: StatLineItem): boolean {
  if (item.category === undefined) return false;
  switch (expected) {
    case "WEAPON":
      return WEAPON.has(item.category);
    case "ARMOUR":
      return ARMOUR.has(item.category);
    default:
      return expected === item.category;
  }
}

function isModOf(
  entry: { base: string; mod: string } | null,
  { refName, modName }: StatLineItem,
): boolean {
  if (entry?.base !== refName) return false;
  return modName === undefined || modName === entry?.mod;
}

function withMergedIds(matches: StatMatch[]): StatMatch {
  const [first] = matches;
  const ids: NonNullable<Stat["trade"]["ids"]> = {};
  for (const { stat } of matches) {
    for (const [type, typeIds] of Object.entries(stat.trade.ids ?? {})) {
      ids[type] = [...new Set([...(ids[type] ?? []), ...typeIds])];
    }
  }
  return {
    ...first,
    stat: { ...first.stat, trade: { ...first.stat.trade, ids } },
  };
}

/** Returns the matches of one group that can be the item's line, or none when the group has no stat for the item. */
export function resolveGroup(
  group: StatGroup,
  matches: StatMatch[],
  modType: ModifierType,
  item: StatLineItem,
): StatMatch[] {
  const { resolve } = group;
  // Tests an only match too: some languages write the 1 of a line in one stat and have # for it in the other
  if (resolve.strat === "with-mod") {
    const { test } = resolve;
    const entryOf = ({ stat }: StatMatch) => test[group.stats.indexOf(stat)];
    const named = matches.filter((match) => isModOf(entryOf(match), item));
    return named.length
      ? named
      : matches.filter((match) => entryOf(match) === null);
  }

  if (matches.length < 2) return matches;
  if (resolve.strat === "trivial-merge") return [withMergedIds(matches)];

  const type =
    modType === ModifierType.AddedAugment ? ModifierType.Augment : modType;
  const testOf = ({ stat }: StatMatch) =>
    resolve.test[group.stats.indexOf(stat)];
  const passing = (passes: (expected: string) => boolean) =>
    matches.filter((match) => {
      const test = testOf(match);
      const expected = typeof test === "string" ? test : test?.[type];
      return expected !== undefined && passes(expected);
    });

  const byName = (expected: string) => expected === item.refName;
  const picked =
    resolve.strat === "with-ref"
      ? [passing(byName)]
      : [
          passing((expected) => isCategory(expected, item)),
          passing((expected) => expected === item.rarity),
          passing(byName),
        ];
  return (
    picked.find((found) => found.length > 0) ??
    matches.filter((match) => testOf(match) === null)
  );
}
