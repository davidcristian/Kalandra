/** Adds the item property filters, such as DPS, and keeps those of a unique out of its default search. */

import { ItemRarity } from "@/parser";
import type { FiltersCreationContext } from "../create-stat-filters";
import { filterItemProp } from "./item-property";

/**
 * Adds the property filters of the item. Those of a unique start turned off beside the filters of its modifiers: the
 * trade site counts the augments of a listing in its DPS and defences, so these alone do not compare the rolls.
 */
export function addPropertyFilters(ctx: FiltersCreationContext): void {
  const { item, statsByType } = ctx;
  filterItemProp(ctx);
  if (item.rarity !== ItemRarity.Unique) return;
  ctx.statsByType = statsByType;
  for (const filter of ctx.filters) filter.disabled = true;
}
