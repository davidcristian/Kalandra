import type { StashListing } from "@/web/appraiser/stash-listings";
import type { ItemPlace } from "@/web/stash-prices/picture-items";

/** A listing of the tab at a place, with only the fields a listing needs. */
export function placed(item: ItemPlace): StashListing {
  const id = `listing-${item.x}-${item.y}`;
  const stash = { name: "kalandra", x: item.x, y: item.y };
  const indexed = "2026-10-28T02:00:00Z";
  return {
    id,
    itemId: id,
    name: "",
    typeLine: "Sapphire Ring",
    baseType: "Sapphire Ring",
    rarity: "Rare",
    stashName: stash.name,
    ...item,
    indexed,
    readAt: 0,
    raw: {
      id,
      item: { id, w: item.w, h: item.h },
      listing: { indexed, stash },
    },
  };
}
