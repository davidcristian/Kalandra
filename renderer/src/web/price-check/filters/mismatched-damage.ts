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

function bestTier(filters: StatFilter[]): number {
  return Math.min(
    ...filters.flatMap(({ sources }) =>
      sources.map(({ modifier }) => modifier.info.tier ?? Infinity),
    ),
  );
}

/**
 * Returns the filters to leave out of a search when an item has damage added to attacks and damage that those attacks do
 * not use: the kind with the worse tier, or the attack damage when both are the same. Few builds use both, so the few
 * items with both are listed far above what a buyer of either kind pays.
 */
export function mismatchedDamage(filters: StatFilter[]): StatFilter[] {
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
