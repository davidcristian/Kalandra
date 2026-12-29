/** The searches that read every listing of an account, since one search returns only the first 50. */

import type { ItemGroup, StashSearch } from "./stash-listings";

const MAX_ITEM_LEVEL = 100;
const MAX_STACK = 5000;

/** Every item with an item level, which gems and currency do not have. */
export const LEVELED: ItemGroup = { levels: [1, MAX_ITEM_LEVEL] };

const WITH_LEVEL = [
  "weapon",
  "armour",
  "accessory",
  "jewel",
  "flask",
  "map",
  "sanctum.relic",
];

const GEMS = ["gem.activegem", "gem.supportgem", "gem.metagem"];

/** The item levels and stack sizes of the listings read so far, which show where to split. */
export interface KnownValues {
  levels: number[];
  stacks: number[];
}

type Range = [number, number];

/** What a full read does with each group. `End` says why it stopped. */
export interface FullReadSteps<End> {
  search: (
    group: ItemGroup,
    oldestFirst: boolean,
  ) => Promise<StashSearch | End>;
  fetch: (search: StashSearch) => Promise<End | null>;
  known: () => KnownValues;
  /** Whether to split a group whose newest and oldest listings are not all of it. */
  canSplit: boolean;
}

/** Splits a range of more than one value in two, at the middle of the known values in it. */
function halves([low, high]: Range, known: number[]): [Range, Range] {
  const inside = known
    .filter((value) => value >= low && value <= high)
    .sort((a, b) => a - b);
  const middle =
    inside[Math.floor(inside.length / 2)] ?? Math.floor((low + high) / 2);
  const end = Math.min(middle, high - 1);
  return [
    [low, end],
    [end + 1, high],
  ];
}

/** Returns the smaller groups that together have the items of a group, or null for one that is not split further. */
export function splitGroup(
  group: ItemGroup,
  known: KnownValues,
): ItemGroup[] | null {
  const { category, levels, stacks } = group;
  if (stacks) {
    if (stacks[0] === stacks[1]) return null;
    return halves(stacks, known.stacks).map((part) => ({
      ...group,
      stacks: part,
    }));
  }
  if (category === "gem") return GEMS.map((name) => ({ category: name }));
  if (category) return null;
  if (!levels) {
    return [
      LEVELED,
      { category: "gem" },
      { category: "currency", stacks: [1, MAX_STACK] },
    ];
  }
  if (levels[0] === levels[1]) {
    return WITH_LEVEL.map((name) => ({ category: name, levels }));
  }
  return halves(levels, known.levels).map((part) => ({ levels: part }));
}

/**
 * Reads the listings that the account's first search left out: those of a group from its newest and its oldest end, or
 * else from its smaller groups. Returns why it stopped, or null when it read every group.
 */
export async function readRest<End extends string>(
  first: StashSearch,
  { search, fetch, known, canSplit }: FullReadSteps<End>,
): Promise<End | null> {
  const waiting: Array<{ group: ItemGroup; done?: StashSearch }> = [
    { group: {}, done: first },
  ];
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    const { group, done } = next;
    const newest = done ?? (await search(group, false));
    if (typeof newest === "string") return newest;
    if (!done) {
      const end = await fetch(newest);
      if (end) return end;
    }
    const { ids, total, isExact } = newest;
    if (ids.length === 0 || (isExact && total <= ids.length)) continue;

    const parts = canSplit ? splitGroup(group, known()) : null;
    if (!parts || (isExact && total <= 2 * ids.length)) {
      const oldest = await search(group, true);
      if (typeof oldest === "string") return oldest;
      const end = await fetch(oldest);
      if (end) return end;
      // Listings of the same second have no fixed order, so both ends can return the same ones
      if (isExact && new Set([...ids, ...oldest.ids]).size >= total) continue;
    }
    if (parts)
      waiting.push(...parts.reverse().map((part) => ({ group: part })));
  }
  return null;
}
