import { AUGMENT_DATA_BY_TRADE_ID } from "@/assets/data";
import { ModifierType, type StatCalculated } from "./modifiers";
import { combinations } from "./utils";

/** Returns each group of the stats that one augment can have together, the largest groups first. */
export function groupsOfOneAugment(
  stats: StatCalculated[],
): StatCalculated[][] {
  const indexesByAugment = new Map<string, Set<number>>();
  stats.forEach(({ stat }, index) => {
    const id = stat.trade.ids?.[ModifierType.Augment]?.[0];
    const augments = id === undefined ? [] : AUGMENT_DATA_BY_TRADE_ID[id];
    for (const { refName } of augments ?? []) {
      const indexes = indexesByAugment.get(refName) ?? new Set();
      indexesByAugment.set(refName, indexes.add(index));
    }
  });

  // Augments can share a group, which has one key: a number with a bit for each of its indexes
  const groups = new Map<number, number[]>();
  for (const indexes of indexesByAugment.values()) {
    for (const group of combinations([...indexes])) {
      const key = group.reduce((sum, index) => sum + 2 ** index, 0);
      if (key) groups.set(key, group);
    }
  }
  return [...groups]
    .toSorted(([keyA, a], [keyB, b]) => b.length - a.length || keyA - keyB)
    .map(([, group]) => group.map((index) => stats[index]));
}
