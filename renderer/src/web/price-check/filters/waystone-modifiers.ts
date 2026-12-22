import { STAT_BY_REF } from "@/assets/data";
import { ItemCategory, ParsedItem } from "@/parser";
import { ModifierType } from "@/parser/modifiers";
import { explicitModifierCount } from "./common";
import { FilterTag, type StatFilter } from "./interfaces";

const MODIFIERS = "# Modifiers";
/** Only a corrupted waystone has this many modifiers, which its price depends on. */
const MANY = 8;

/** Returns the filter for the number of modifiers of a waystone with eight or more. */
export function manyModifiersFilter(item: ParsedItem): StatFilter[] {
  if (item.category !== ItemCategory.Map) return [];
  const { total } = explicitModifierCount(item);
  const tradeId = STAT_BY_REF(MODIFIERS, ModifierType.Pseudo)?.trade.ids
    ?.pseudo;
  if (total < MANY || !tradeId) return [];
  return [
    {
      tradeId,
      statRef: MODIFIERS,
      text: MODIFIERS,
      tag: FilterTag.Pseudo,
      sources: [],
      disabled: false,
      roll: {
        value: total,
        min: total,
        max: undefined,
        default: { min: total, max: total },
        dp: false,
        isNegated: false,
      },
    },
  ];
}
