import { stat } from "@/assets/data";
import { ItemRarity, ParsedItem } from "@/parser";
import type { FiltersCreationContext } from "./create-stat-filters";
import { FilterTag, StatFilter } from "./interfaces";
import { filterPseudo } from "./pseudo";

const ELEMENTAL_TOTAL = stat("#% total Elemental Resistance");
const CHAOS_TOTAL = stat("#% total to Chaos Resistance");

function addsTo(total: StatFilter | undefined, filter: StatFilter): boolean {
  return Boolean(
    total?.sources.some((source) => source.stat.stat.ref === filter.statRef),
  );
}

/**
 * Returns the exact filters of a magic item with the total elemental resistance in place of a modifier of one element,
 * so the search compares it with bases of every element. The replaced filters move to the hidden ones.
 */
export function totalResistanceOfBase(
  filters: StatFilter[],
  item: ParsedItem,
  searchStatRange: number,
): StatFilter[] {
  if (item.rarity !== ItemRarity.Magic) return filters;
  const ctx: FiltersCreationContext = {
    item,
    searchInRange: Math.min(2, searchStatRange),
    filters: [],
    statsByType: item.statsByType,
  };
  filterPseudo(ctx);
  const total = ctx.filters.find(({ statRef }) => statRef === ELEMENTAL_TOTAL);
  const chaos = ctx.filters.find(({ statRef }) => statRef === CHAOS_TOTAL);
  // The total leaves out the chaos part of a modifier of two resistances, so that one keeps its own filter
  const replaced = filters.filter(
    (filter) =>
      filter.tag === FilterTag.Explicit &&
      addsTo(total, filter) &&
      !addsTo(chaos, filter),
  );
  if (!total || !replaced.length) return filters;

  total.disabled = replaced.every(({ disabled }) => disabled);
  const shown = filters.flatMap((filter) => {
    if (filter === replaced[0]) return [total];
    return replaced.includes(filter) ? [] : [filter];
  });
  const hidden = replaced.map((filter) => ({
    ...filter,
    disabled: true,
    hidden: "filters.hide_ele_res",
  }));
  return [...shown, ...hidden];
}
