import type { ShownItem } from "@/web/stash-prices/item-look";
import type { ItemPlace } from "@/web/stash-prices/picture-items";

/** Returns the look of an icon, which no other one has. */
const lookOf = (icon: number) =>
  Array.from({ length: 27 }, (_, at) => ((icon + 1) * 37 * (at + 1)) % 251);

/** Returns the item as a picture shows it with an icon. */
export const withIcon = (item: ItemPlace, icon: number): ShownItem => ({
  ...item,
  look: lookOf(icon),
});

/** Returns one item for each icon, as the game fills a tab: down each column. */
export const tabOf = (icons: readonly number[]): ShownItem[] =>
  icons.map((icon, at) =>
    withIcon({ x: Math.floor(at / 12), y: at % 12, w: 1, h: 1 }, icon),
  );

/** Returns a listing at the place of each item, with an id for the place, as the site sent it at a time. */
export const listingsOf = (items: readonly ItemPlace[], readAt = 0) =>
  items.map(({ x, y, w, h }) => ({ id: `l-${x}-${y}`, x, y, w, h, readAt }));
