import {
  AUGMENT_DATA_BY_TRADE_ID,
  type BaseType,
  ITEM_BY_REF,
} from "@/assets/data";
import type { ParsedModifier } from "./advanced-mod-desc";
import { ModifierType, type StatCalculated } from "./modifiers";
import { avg } from "./utils";

function modifiedBfs(
  remaining: number,
  combo: number[],
  available: number[],
): number[] | null {
  if (remaining === 0) return [...combo];
  // The search gives no result once 7 values can stay below the target, as 7 of the smallest do here
  const smallest = Math.max(0, Math.min(...available));
  if (available.length > 8 || remaining > 7 * smallest) return [];

  let best: number[] | null = null;
  for (const augValue of available) {
    if (augValue > remaining) {
      // overflow
      continue;
    }
    combo.push(augValue);
    const result = modifiedBfs(remaining - augValue, combo, available);
    combo.pop();
    if (result) {
      if (!best || result.length < best.length) {
        best = result;
      } else if (result.length === best.length) {
        const resultMax = mostRepeats(result);
        const bestMax = mostRepeats(best);
        if (resultMax > bestMax) {
          best = result;
        } else if (resultMax === bestMax) {
          const resultSet = new Set(result);
          const bestSet = new Set(best);
          if (resultSet.size < bestSet.size) {
            // use one with more duplicates
            best = result;
          }
        }
      }
    }
  }
  return best?.toSorted((a, b) => b - a) ?? null;
}

function mostRepeats(values: number[]) {
  return Math.max(...values.map((v) => values.filter((x) => x === v).length));
}

function firstItemByRef(refName: string): BaseType[] {
  return ITEM_BY_REF("ITEM", refName)?.slice(0, 1) ?? [];
}

export function determineAugments(
  mod: ParsedModifier,
  statCalcs: StatCalculated[],
): BaseType[] {
  if (mod.info.type !== ModifierType.Augment) return [];
  const augmentAppliedValue = statCalcs
    .map((s) => s.sources[0].contributes?.value)
    .filter((v) => v !== undefined);

  const allTradeIds = statCalcs.flatMap(
    (c) => c.stat.trade.ids?.[ModifierType.Augment]?.[0] ?? [],
  );
  const allPossibleAugments = allTradeIds
    .map((id) => AUGMENT_DATA_BY_TRADE_ID[id])
    .filter((v) => v !== undefined);

  const augmentRefSets = allPossibleAugments.map(
    (augGroup) => new Set(augGroup.map((a) => a.refName)),
  );

  const morePossibleAugments = augmentRefSets.reduce((acc, set) => {
    return set.intersection(acc);
  }, augmentRefSets[0]);

  // intersect all possible augments
  const possibleAugments = allPossibleAugments
    .map((augGroup) =>
      augGroup.filter((aug) => morePossibleAugments.has(aug.refName)),
    )
    .find((f) => f.length);

  if (!possibleAugments) return [];

  // something like "Raven-Touched"
  if (!augmentAppliedValue || !augmentAppliedValue.length) {
    const singleAugment = possibleAugments[0];
    return firstItemByRef(singleAugment.refName);
  }

  if (augmentAppliedValue.length > 1) {
    const likelyAugment = possibleAugments.find(
      (aug) =>
        new Set(aug.values).intersection(new Set(augmentAppliedValue)).size ===
        augmentAppliedValue.length,
    );
    if (!likelyAugment) return [];
    return firstItemByRef(likelyAugment.refName);
  }

  // // Calculate how many of this augment are in the item
  const availableAugmentValues = possibleAugments
    .map((augment) => {
      if (augment.values.length === 1) return augment.values[0];

      // stats like "# to # added Lightning Damage"
      if ((augment.baseStat.match(/#/g) || []).length > 1) {
        const sum = augment.values.reduce((a, b) => a + b, 0);
        return sum / augment.values.length || 0;
      }

      // everything else
      return augment.values[0];
    })
    .toSorted((a, b) => b - a);

  // BFS to find all combinations with minimum count
  const likelyValues =
    modifiedBfs(augmentAppliedValue[0], [], availableAugmentValues) ?? [];

  return likelyValues.flatMap((v) => {
    const augment = possibleAugments.find(
      (aug) =>
        aug.values.some((augVal) => augVal === v) || avg(aug.values) === v,
    );
    return augment ? firstItemByRef(augment.refName) : [];
  });
}

// eslint-disable-next-line @typescript-eslint/naming-convention -- the name marks an object exported only for tests
export const __testExports = { modifiedBfs };
