import { createFilters } from "./create-item-filters";
import {
  createExactStatFilters,
  initUiModFilters,
} from "./create-stat-filters";
import { ItemCategory, ItemRarity, ParsedItem } from "@/parser";
import type { FilterPreset } from "./interfaces";
import { hasCraftingValue, likelyFinishedItem } from "./common";
import { createUniquePresets, PRESET_UNIQUES } from "./create-unique-filters";
import { totalResistanceOfBase } from "./base-item-resistance";
import { isFracturedBase } from "./fractured-base";
import { enableBaseItemLevel, enableValuableOfBase } from "./value-filters";

export function createPresets(
  item: ParsedItem,
  opts: {
    league: string;
    currency: string | undefined;
    listingType:
      | "securable"
      | "any"
      | "online"
      | "available"
      | "onlineleague"
      | undefined;
    collapseListings: "app" | "api";
    activateStockFilter: boolean;
    searchStatRange: number;
    useEn: boolean;
    defaultAllSelected: boolean;
    valuableSelected: boolean;
  },
): { presets: FilterPreset[]; active: string } {
  if (
    item.isUnidentified ||
    item.rarity === ItemRarity.Normal ||
    (!item.info.craftable && item.rarity !== ItemRarity.Unique) ||
    ((item.category === ItemCategory.Flask ||
      item.category === ItemCategory.Relic ||
      item.category === ItemCategory.Tablet ||
      item.category === ItemCategory.Wombgift ||
      item.category === ItemCategory.AssassinCoin) &&
      item.rarity !== ItemRarity.Unique) ||
    (item.category === ItemCategory.Currency && item.trials?.numberOfTrials)
  ) {
    return {
      active: "filters.preset_exact",
      presets: [
        {
          id: "filters.preset_exact",
          filters: createFilters(item, { ...opts, exact: true }),
          stats: createExactStatFilters(item, item.statsByType, opts),
        },
      ],
    };
  }

  if (PRESET_UNIQUES.has(item.info.refName)) {
    return createUniquePresets(item, opts);
  }

  const pseudoPreset: FilterPreset = {
    id: "filters.preset_pseudo",
    filters: createFilters(item, { ...opts, exact: false }),
    stats: initUiModFilters(item, opts),
  };
  if (opts.valuableSelected) {
    enableBaseItemLevel(pseudoPreset.filters, pseudoPreset.stats, item);
  }

  if (likelyFinishedItem(item) || !hasCraftingValue(item)) {
    return { active: pseudoPreset.id, presets: [pseudoPreset] };
  }

  const baseItemPreset: FilterPreset = {
    id: "filters.preset_base_item",
    filters: createFilters(item, { ...opts, exact: true }),
    stats: totalResistanceOfBase(
      createExactStatFilters(item, item.statsByType, opts),
      item,
      opts.searchStatRange,
    ),
  };
  if (opts.valuableSelected) {
    enableValuableOfBase(baseItemPreset.stats, pseudoPreset.stats, item);
  }

  const sellsAsBase =
    opts.valuableSelected && isFracturedBase(item, baseItemPreset.stats);
  return {
    active: sellsAsBase ? baseItemPreset.id : pseudoPreset.id,
    presets: [pseudoPreset, baseItemPreset],
  };
}
