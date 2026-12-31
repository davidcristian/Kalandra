import { stat, type Stat } from "@/assets/data";
import { incrRoll } from "./advanced-mod-desc";
import type { StatCalculated } from "./modifiers";

/** An increase to the effect of the augments in an item, of those with one item tag or of all. */
export interface EffectIncrease {
  tag: string | undefined;
  percent: number;
}

const TAG_BY_REF = new Map<string, string | undefined>([
  [stat("#% increased effect of Socketed Augment Items"), undefined],
  [stat("#% increased effect of Socketed Runes"), "rune"],
  [stat("#% increased effect of Socketed Soul Cores"), "soul_core"],
]);

/** Returns the increase that a stat gives to the effect of augments, or none for any other stat. */
export function increaseOfStat(ref: string, percent: number): EffectIncrease[] {
  return TAG_BY_REF.has(ref) ? [{ tag: TAG_BY_REF.get(ref), percent }] : [];
}

/** Returns the increases that the stats of an item give to the effect of its augments. */
export function effectIncreases(stats: StatCalculated[]): EffectIncrease[] {
  return stats.flatMap(({ stat, sources }) =>
    sources.flatMap(({ contributes }) =>
      increaseOfStat(stat.ref, contributes?.value ?? 0),
    ),
  );
}

/** Returns the sum of the increases that apply to an augment with the item tags. */
export function increaseFor(
  increases: EffectIncrease[],
  tags: string[],
): number {
  return increases
    .filter(({ tag }) => tag === undefined || tags.includes(tag))
    .reduce((sum, { percent }) => sum + percent, 0);
}

/**
 * Returns the values of an augment's line with its effect increased. The game rounds each value of each augment
 * towards zero: two Greater Iron Runes of 18% with 60% increased effect give 56%, not 57%.
 */
export function increasedValues(
  values: number[],
  percent: number,
  text: string,
  stat: Pick<Stat, "ref" | "dp"> | undefined,
): number[] {
  // A text without a number stays the same. That a rune does not increase its own increase is an assumption
  const stays = !text.includes("#") || (stat && TAG_BY_REF.has(stat.ref));
  if (!percent || stays) return values;
  return values.map((value) => incrRoll(value, percent, stat?.dp ? 2 : 0));
}
