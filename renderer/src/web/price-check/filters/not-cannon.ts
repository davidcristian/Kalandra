import { STAT_BY_REF } from "@/assets/data";
import { ItemCategory, ItemRarity, ParsedItem } from "@/parser";
import { ModifierType } from "@/parser/modifiers";
import { FilterTag, type StatFilter } from "./interfaces";

export const CANNON = "Trarthan Cannon";
const CANNON_IMPLICIT = "Cannot load or fire Ammunition";

/** Returns the filter that leaves cannons out of a crossbow's search, since the trade site lists them as crossbows. */
export function notCannonFilter(
  item: ParsedItem,
  hidden?: string,
): StatFilter[] {
  if (
    item.category !== ItemCategory.Crossbow ||
    item.rarity === ItemRarity.Unique ||
    item.info.refName === CANNON
  ) {
    return [];
  }
  const stat = STAT_BY_REF(CANNON_IMPLICIT, ModifierType.Implicit);
  const tradeId = stat?.trade.ids?.[ModifierType.Implicit];
  if (!stat || !tradeId) return [];
  return [
    {
      tradeId,
      statRef: stat.ref,
      text: stat.matchers[0].string,
      tag: FilterTag.Not,
      sources: [],
      hidden,
      disabled: false,
      not: true,
    },
  ];
}
