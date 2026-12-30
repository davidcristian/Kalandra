/** Splits the listings of an account into groups that are small enough for the trade site's searches. */

/** The most listings that a part of a split should have. Two searches return up to 100. */
const PER_PART = 70;
/** A group above this has too many items of one level, so it is split by category first. */
const MANY = 250;
export const MAX_ITEM_LEVEL = 100;
export const MAX_STACK = 5000;
/** Typical item levels and stack sizes, one for each twentieth of an account's listings. They only say where to cut. */
const LEVELS = [
  40, 60, 66, 70, 74, 76, 78, 78, 79, 79, 79, 80, 80, 80, 80, 81, 81, 81, 82,
  82,
];
const STACKS = [
  1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 4, 5, 6, 8, 10, 13, 17, 25, 40, 100,
];
const RARITIES = ["rare", "magic", "normal", "unique"];

/** The trade site's categories of items with an item level, with the parts of each. */
const WITH_LEVEL: Record<string, string[]> = {
  "map": [
    "map.waystone",
    "map.tablet",
    "map.barya",
    "map.ultimatum",
    "map.bosskey",
    "map.fragment",
    "map.logbook",
    "map.breachstone",
  ],
  "armour": [
    "armour.helmet",
    "armour.chest",
    "armour.gloves",
    "armour.boots",
    "armour.focus",
    "armour.towershield",
    "armour.targe",
    "armour.crestshield",
    "armour.buckler",
    "armour.quiver",
  ],
  "weapon": [
    "weapon.wand",
    "weapon.sceptre",
    "weapon.staff",
    "weapon.warstaff",
    "weapon.bow",
    "weapon.crossbow",
    "weapon.spear",
    "weapon.talisman",
    "weapon.onemace",
    "weapon.twomace",
    "weapon.flail",
    "weapon.claw",
    "weapon.dagger",
    "weapon.onesword",
    "weapon.twosword",
    "weapon.oneaxe",
    "weapon.twoaxe",
    "weapon.trap",
    "weapon.rod",
  ],
  "accessory": ["accessory.ring", "accessory.amulet", "accessory.belt"],
  "jewel": [],
  "flask": ["flask.charm", "flask.life", "flask.mana"],
  "sanctum.relic": [],
};
const GEMS = ["gem.activegem", "gem.supportgem", "gem.metagem"];

export type Range = [number, number];

/** A part of the account's listings, as the trade site's filters name it. */
export interface Group {
  levels?: Range;
  stacks?: Range;
  category?: string;
  rarity?: string;
}

export const isCategory = (name: string) =>
  ["gem", "currency", ...GEMS].includes(name) ||
  Object.entries(WITH_LEVEL).some((names) => names.flat().includes(name));
export const isRarity = (name: string) => RARITIES.includes(name);

/** Cuts a range into up to `count` parts, with about as many of the typical values in each. */
function cut(
  [low, high]: Range,
  typical: readonly number[],
  count: number,
): Range[] {
  if (low === high) return [];
  const inside = typical.filter((value) => value >= low && value < high);
  // Each end is a typical value, so more parts than this would only repeat an end
  const most = Math.min(count, inside.length + 1);
  const ends = Array.from(
    { length: most - 1 },
    (_, index) => inside[Math.floor(((index + 1) * inside.length) / most)],
  );
  const middle = Math.floor((low + high) / 2);
  const parts: Range[] = [];
  let start = low;
  for (const end of [...new Set(inside.length > 0 ? ends : [middle]), high]) {
    parts.push([start, end]);
    start = end + 1;
  }
  return parts;
}

/** Returns the parts of a group with item levels, by its category first when it has many items. */
function splitLeveled(group: Group, total: number, count: number): Group[] {
  const { levels = [1, MAX_ITEM_LEVEL], category, rarity } = group;
  const names = category
    ? (WITH_LEVEL[category] ?? [])
    : Object.keys(WITH_LEVEL);
  const byCategory = names.map((name) => ({ ...group, category: name }));
  const byLevel = cut(levels, LEVELS, count).map((part) => ({
    ...group,
    levels: part,
  }));
  const byRarity = rarity
    ? []
    : RARITIES.map((name) => ({ ...group, rarity: name }));
  const ways =
    total > MANY
      ? [byCategory, byLevel, byRarity]
      : [byLevel, byCategory, byRarity];
  return ways.find((parts) => parts.length > 0) ?? [];
}

/** Returns the smaller groups that together have the `total` listings of a group, or none for one that has no parts. */
export function splitGroup(group: Group, total: number): Group[] {
  const { levels, stacks = [1, MAX_STACK], category } = group;
  const count = Math.max(2, Math.ceil(total / PER_PART));
  if (!levels && !category) {
    // Gems and currency have no item level, so no search by item level returns them
    return [
      { levels: [1, MAX_ITEM_LEVEL] },
      { category: "currency" },
      { category: "gem" },
    ];
  }
  if (category === "currency") {
    return cut(stacks, STACKS, count).map((part) => ({
      category,
      stacks: part,
    }));
  }
  if (category === "gem") return GEMS.map((name) => ({ category: name }));
  return levels ? splitLeveled(group, total, count) : [];
}
