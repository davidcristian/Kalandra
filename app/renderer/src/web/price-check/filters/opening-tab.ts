import { ItemRarity, ParsedItem } from "@/parser";
import { createPresets } from "./create-presets";

const BASE_ITEM = "filters.preset_base_item";

/**
 * Returns the presets of the price check window. It opens a magic item on the Base item tab, if the item has that tab,
 * since such an item sells as a base to craft on.
 */
export function createWindowPresets(
  item: ParsedItem,
  opts: Parameters<typeof createPresets>[1],
): ReturnType<typeof createPresets> {
  const { presets, active } = createPresets(item, opts);
  const opensBaseItem =
    item.rarity === ItemRarity.Magic &&
    presets.some(({ id }) => id === BASE_ITEM);
  return { presets, active: opensBaseItem ? BASE_ITEM : active };
}
