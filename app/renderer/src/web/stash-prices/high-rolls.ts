/** Finds the uniques whose rolls make them worth more than the price of their name in the price file. */

import {
  FilterTag,
  type StatFilter,
} from "@/web/price-check/filters/interfaces";

/** The place in its range from which a roll is high, where 0 is the worst roll and 1 the best. */
const HIGH_ROLL = 0.9;
/** The share of the rolls that must be high, since with many rolls one of them is often high by chance. */
const HIGH_SHARE = 0.4;
const ROUNDING = 1e-6;

/**
 * Returns the place of a filter's roll in its range, or null for a filter whose roll has no better end and for a
 * property such as DPS, which only sums up rolls that have filters of their own.
 */
function rollQuality({ roll, hidden, tag }: StatFilter): number | null {
  if (hidden || tag === FilterTag.Property || !roll?.bounds) return null;
  const { min, max } = roll.bounds;
  const hasMin = roll.min !== undefined;
  const hasMax = roll.max !== undefined;
  if (max <= min || hasMin === hasMax) return null;
  return (hasMin ? roll.value - min : max - roll.value) / (max - min);
}

/**
 * Turns on the filters of the high rolls when enough of a unique's rolls are high, so that a search finds only items
 * with such rolls. Returns whether it did.
 */
export function enableHighRolls(filters: readonly StatFilter[]): boolean {
  const rolls = filters.flatMap((filter) => {
    const quality = rollQuality(filter);
    return quality === null ? [] : [{ filter, quality }];
  });
  const high = rolls.filter(({ quality }) => quality >= HIGH_ROLL - ROUNDING);
  if (high.length === 0 || high.length < rolls.length * HIGH_SHARE) {
    return false;
  }
  for (const { filter } of high) filter.disabled = false;
  return true;
}
