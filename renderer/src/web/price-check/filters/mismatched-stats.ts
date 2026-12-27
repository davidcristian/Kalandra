import { stat } from "@/assets/data";
import { StatFilter } from "./interfaces";

type DamageType = "physical" | "fire" | "cold" | "lightning" | "chaos";

const ADDED_TO_ATTACKS = new Map<string, DamageType>([
  [stat("Adds # to # Physical Damage to Attacks"), "physical"],
  [stat("Adds # to # Fire damage to Attacks"), "fire"],
  [stat("Adds # to # Cold damage to Attacks"), "cold"],
  [stat("Adds # to # Lightning damage to Attacks"), "lightning"],
  [stat("Adds # to # Chaos Damage to Attacks"), "chaos"],
]);

/** The stats that attacks of another damage type do not use, or attacks of any type for null. */
const NOT_FOR_ATTACKS = new Map<string, DamageType | null>([
  [stat("#% increased Fire Damage"), "fire"],
  [stat("#% increased Cold Damage"), "cold"],
  [stat("#% increased Lightning Damage"), "lightning"],
  [stat("#% increased Chaos Damage"), "chaos"],
  [stat("#% increased Spell Damage"), null],
  [stat("#% increased Cast Speed"), null],
]);

const MINION_LEVELS = stat("# to Level of all Minion Skills");

/** The stats that only the player's own hits use, not those of minions. */
const FOR_OWN_HITS = new Set([
  stat("#% increased Critical Damage Bonus"),
  stat("#% to Critical Damage Bonus"),
  stat("#% increased Critical Damage Bonus for Attack Damage"),
  stat("#% increased Critical Spell Damage Bonus"),
  stat("#% increased Critical Hit Chance"),
  stat("#% to Critical Hit Chance"),
  stat("#% increased Critical Hit Chance for Attacks"),
  stat("#% increased Critical Hit Chance for Spells"),
  stat("#% increased Attack Speed"),
  ...ADDED_TO_ATTACKS.keys(),
  ...NOT_FOR_ATTACKS.keys(),
]);

function bestTier(filters: StatFilter[]): number {
  return Math.min(
    ...filters.flatMap(({ sources }) =>
      sources.map(({ modifier }) => modifier.info.tier ?? Infinity),
    ),
  );
}

/**
 * Returns the filters to leave out when an item has levels of Minion Skills and stats of the player's own hits: the kind
 * with the worse tier, or the stats of the hits when both are the same.
 */
function mismatchedMinions(filters: StatFilter[]): StatFilter[] {
  const minions = filters.filter(({ statRef }) => statRef === MINION_LEVELS);
  const hits = filters.filter(({ statRef }) => FOR_OWN_HITS.has(statRef));
  if (minions.length === 0 || hits.length === 0) return [];
  return bestTier(hits) < bestTier(minions) ? minions : hits;
}

/**
 * Returns the filters to leave out when an item has damage added to attacks and damage that those attacks do not use: the
 * kind with the worse tier, or the attack damage when both are the same.
 */
function mismatchedAttacks(filters: StatFilter[]): StatFilter[] {
  const added = filters.filter(({ statRef }) => ADDED_TO_ATTACKS.has(statRef));
  const other = filters.filter(({ statRef }) => NOT_FOR_ATTACKS.has(statRef));
  const addedTypes = new Set(
    added.map(({ statRef }) => ADDED_TO_ATTACKS.get(statRef)),
  );
  const isUsedTogether = other.some(({ statRef }) => {
    const type = NOT_FOR_ATTACKS.get(statRef);
    return type != null && addedTypes.has(type);
  });
  if (added.length === 0 || other.length === 0 || isUsedTogether) return [];
  return bestTier(added) < bestTier(other) ? other : added;
}

/**
 * Returns the filters to leave out of a search of an item with two kinds of stats. Few builds use both, so the few items
 * with both are listed far above what a buyer of either kind pays.
 */
export function mismatchedStats(filters: StatFilter[]): StatFilter[] {
  const leftOut = mismatchedMinions(filters);
  const kept = filters.filter((filter) => !leftOut.includes(filter));
  return [...leftOut, ...mismatchedAttacks(kept)];
}
