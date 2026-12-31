import { ITEMS_ITERATOR, type BaseType, type Stat } from "@/assets/data";
import { cachePerDataLoad } from "@/assets/data/loads";
import {
  effectValues,
  selectAugmentEffectByItemCategory,
  statOfLine,
} from "./augment-builder";
import {
  type EffectIncrease,
  effectIncreases,
  increasedValues,
  increaseFor,
} from "./augment-effect";
import type { ItemCategory } from "./meta";
import { ModifierType, type StatCalculated } from "./modifiers";
import type { ParsedItem } from "./ParsedItem";

interface AugmentLine {
  tradeId: string;
  text: string;
  /** The numbers that one copy gives without an increased effect. */
  numbers: number[];
  stat: Stat | undefined;
  /** Whether no other augment gives this stat to an item of the category. */
  isOwn: boolean;
}

interface AugmentStat extends AugmentLine {
  /** The value of one copy in the item, as `valueOf` gives it. */
  value: number | undefined;
}

interface Augment<T = AugmentStat> {
  item: BaseType;
  stats: T[];
}

/** The values of the item's stats that no found augment gives yet. */
type ValuesLeft = Map<StatCalculated, number | undefined>;

// The game can show a value with decimals rounded, such as 4.65 as 4.7. How it rounds them is an assumption
const DECIMAL_TOLERANCE = 0.1;
// Three times 0.3 taken from 0.9 does not leave exactly 0
const NO_TOLERANCE = 1e-6;
const LONGEST_COMBINATION = 7;

/** Returns the augments that together give the augment stats of an item, one for each copy and at most one for each socket. */
export function findAugments(
  stats: StatCalculated[],
  item: ParsedItem,
): BaseType[] {
  const sockets = item.augmentSockets?.current ?? 0;
  const increases = effectIncreases(item.statsByType);
  const augments = (item.category ? augmentsOf(item.category) : []).map(
    (augment) => inItem(augment, increases),
  );
  const left: ValuesLeft = new Map(
    stats.map((stat) => [stat, valueOf(numbersOf(stat))]),
  );
  const several = takeWithSeveralStats(
    augments.filter((augment) => augment.stats.length > 1),
    left,
    sockets,
  );
  const single = findWithOneStat(
    augments.filter((augment) => augment.stats.length === 1),
    left,
    sockets - several.length,
  );
  return [...several, ...single];
}

function numbersOf({ sources }: StatCalculated): number[] {
  const { numbers, roll } = sources[0].stat;
  // A stat from the trade site's list has only its roll
  return numbers ?? (roll ? [roll.value] : []);
}

/**
 * Returns one value for the numbers of a line, or undefined for a line without one. The values of two lines add up as
 * their numbers do, so both numbers of "Adds 27 to 45 Cold Damage" count, and not only their average.
 */
function valueOf(numbers: number[]): number | undefined {
  if (!numbers.length) return undefined;
  return numbers.reduce((value, number) => value * 100_000 + number, 0);
}

/** Returns the difference from an item's value within which the values of augments have the same text. */
function toleranceOf({ stat }: StatCalculated): number {
  return stat.dp ? DECIMAL_TOLERANCE : NO_TOLERANCE;
}

const augmentsOf = cachePerDataLoad(
  (category: ItemCategory): Array<Augment<AugmentLine>> => {
    const augments = [
      ...ITEMS_ITERATOR('"craftable": {"category": "SoulCore"}'),
    ].map((item) => {
      const lines =
        selectAugmentEffectByItemCategory(category, item.augment) ?? [];
      const values = effectValues(lines);
      const stats = lines.flatMap((line, index) => {
        const { string: text, tradeId } = line;
        if (!tradeId || text.startsWith("Bonded")) return [];
        const numbers = values[index];
        return [{ tradeId: tradeId[0], text, numbers, stat: statOfLine(line) }];
      });
      return { item, stats };
    });
    const texts = augments.flatMap(({ stats }) =>
      stats.map(({ text }) => text),
    );
    const isOwn = (text: string) =>
      texts.indexOf(text) === texts.lastIndexOf(text);
    return augments.map(({ item, stats }) => ({
      item,
      stats: stats.map((stat) => ({ ...stat, isOwn: isOwn(stat.text) })),
    }));
  },
);

/** Returns the augment with the values that it has in an item with the increases to the effect of augments. */
function inItem(
  { item, stats }: Augment<AugmentLine>,
  increases: EffectIncrease[],
): Augment {
  const percent = increaseFor(increases, item.tags);
  return {
    item,
    stats: stats.map((line) => ({
      ...line,
      value: valueOf(
        increasedValues(line.numbers, percent, line.text, line.stat),
      ),
    })),
  };
}

/** Tells whether the item's stat is the augment's. Two trade stats can share a text, of which the item has the first. */
function isSameStat({ stat, sources }: StatCalculated, own: AugmentStat) {
  return (
    stat.trade.ids?.[ModifierType.Augment]?.[0] === own.tradeId ||
    sources[0].stat.translation.string === own.text
  );
}

/** Finds the copies of each augment by a stat of its own, and takes all their values out of `left`. */
function takeWithSeveralStats(
  augments: Augment[],
  left: ValuesLeft,
  sockets: number,
): BaseType[] {
  const present = augments.flatMap(({ item, stats }) => {
    const given = stats.flatMap((own) => {
      const stat = [...left.keys()].find((stat) => isSameStat(stat, own));
      return stat ? [{ value: own.value, isOwn: own.isOwn, stat }] : [];
    });
    if (!given.some(({ isOwn }) => isOwn)) return [];
    const numbers = given.filter(({ value }) => value !== undefined);
    return [{ item, given, numbers, own: numbers.filter((n) => n.isOwn) }];
  });

  let free = sockets;
  // Without a number of its own, an augment shows its copies only in what the others leave of a shared stat
  return present
    .toSorted((a, b) => Number(!a.own.length) - Number(!b.own.length))
    .flatMap(({ item, given, numbers, own }) => {
      const copies = own.length
        ? copiesOf(own, left, free)
        : copiesOf(numbers, left, free) || Math.min(1, free);
      if (!copies) return [];
      free -= copies;
      for (const { stat, value = 0 } of given) {
        const rest = (left.get(stat) ?? 0) - copies * value;
        if (rest) left.set(stat, rest);
        else left.delete(stat);
      }
      return Array<BaseType>(copies).fill(item);
    });
}

/** Returns the number of copies when every stat shows that same whole number of at most `most`, else 0. */
function copiesOf(
  given: Array<{ stat: StatCalculated; value: number | undefined }>,
  left: ValuesLeft,
  most: number,
): number {
  const counts = given.map(({ stat, value = 0 }) => {
    const total = left.get(stat) ?? 0;
    const copies = Math.round(total / value);
    const isCount = Math.abs(total - copies * value) <= toleranceOf(stat);
    return isCount && copies > 0 && copies <= most ? copies : 0;
  });
  return counts.every((copies) => copies === counts[0]) ? (counts[0] ?? 0) : 0;
}

/** Returns for each stat that is left the fewest augments that together give its value. */
function findWithOneStat(
  augments: Augment[],
  left: ValuesLeft,
  sockets: number,
): BaseType[] {
  let free = sockets;
  return [...left].flatMap(([stat, total = 0]) => {
    if (!free) return [];
    const options = augments.filter(({ stats }) => isSameStat(stat, stats[0]));
    const withoutNumber = options.find(({ stats }) => !stats[0].value);
    if (withoutNumber) {
      free -= 1;
      return [withoutNumber.item];
    }

    // The search takes positive values, and augments with the sign of the total are enough to reach it
    const byValue = new Map<number, BaseType>();
    for (const { item, stats } of options) {
      const value = (stats[0].value ?? 0) * Math.sign(total);
      if (value > 0 && !byValue.has(value)) byValue.set(value, item);
    }
    const values = [...byValue.keys()].toSorted((a, b) => b - a);
    const found =
      total &&
      modifiedBfs(Math.abs(total), [], values, free, toleranceOf(stat));
    const items = (found || []).flatMap((value) => byValue.get(value) ?? []);
    free -= items.length;
    return items;
  });
}

/** Returns the fewest of the values, each any number of times and at most `most`, that add up to the target. */
function modifiedBfs(
  remaining: number,
  combo: number[],
  available: number[],
  most = LONGEST_COMBINATION,
  tolerance = NO_TOLERANCE,
): number[] | null {
  if (Math.abs(remaining) <= tolerance) return [...combo];
  if (combo.length >= Math.min(most, LONGEST_COMBINATION)) return null;
  if (available.length > 8) return null;

  let best: number[] | null = null;
  for (const [index, augValue] of available.entries()) {
    if (augValue > remaining + tolerance) continue;
    combo.push(augValue);
    // Only this value and those after it, so each combination is tried in one order
    const rest = available.slice(index);
    const result = modifiedBfs(
      remaining - augValue,
      combo,
      rest,
      most,
      tolerance,
    );
    combo.pop();
    if (result && (!best || isBetter(result, best))) best = result;
  }
  return best?.toSorted((a, b) => b - a) ?? null;
}

/** Tells whether a combination has fewer values than the other, or as many with more of one value. */
function isBetter(result: number[], best: number[]): boolean {
  if (result.length !== best.length) return result.length < best.length;
  const more = mostRepeats(result) - mostRepeats(best);
  return more ? more > 0 : new Set(result).size < new Set(best).size;
}

function mostRepeats(values: number[]) {
  return Math.max(...values.map((v) => values.filter((x) => x === v).length));
}

// eslint-disable-next-line @typescript-eslint/naming-convention -- the name marks an object exported only for tests
export const __testExports = { modifiedBfs };
