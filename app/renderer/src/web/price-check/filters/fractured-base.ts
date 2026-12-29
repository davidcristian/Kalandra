import { ItemRarity, ParsedItem } from "@/parser";
import { EXPLICIT_MOD_TYPES, ModifierType } from "@/parser/modifiers";
import { hasHighItemLevel } from "./common";
import { FilterTag, StatFilter } from "./interfaces";
import { VALUABLE_STATS } from "./value-filters";

// Half of the six that a rare item can have, so a buyer has at least three left to add
const MAX_MODIFIERS = 3;
// A modifier of a worse tier adds little to the price of an item that still needs three more
const GOOD_TIER = 2;

/** Returns true for the search of a fractured modifier of the best tier that sets most of an item's price. */
function isBestFracture({ tag, disabled, statRef, sources }: StatFilter) {
  return (
    tag === FilterTag.Fractured &&
    !disabled &&
    VALUABLE_STATS.has(statRef) &&
    sources.some(
      ({ modifier: { info } }) =>
        info.type === ModifierType.Fractured && info.tier === 1,
    )
  );
}

/**
 * Returns true for a rare item that buyers craft on: at most three modifiers, of which only the fractured one is good.
 * `baseStats` are the stat filters of its Base item tab, which must search that modifier: the trade site lacks some.
 */
export function isFracturedBase(
  item: ParsedItem,
  baseStats: StatFilter[],
): boolean {
  const modifiers = item.newMods.filter(({ info }) =>
    EXPLICIT_MOD_TYPES.has(info.type),
  );
  return (
    item.rarity === ItemRarity.Rare &&
    hasHighItemLevel(item) &&
    modifiers.length <= MAX_MODIFIERS &&
    baseStats.some(isBestFracture) &&
    modifiers.every(
      ({ info, stats }) =>
        info.type === ModifierType.Fractured ||
        (info.tier !== undefined &&
          info.tier > GOOD_TIER &&
          !stats.some(({ stat }) => VALUABLE_STATS.has(stat.ref))),
    )
  );
}
