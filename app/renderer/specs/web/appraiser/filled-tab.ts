import type { ItemPlace } from "@/web/stash-prices/picture-items";
import { seededRandom } from "../stash-prices/synthetic-stash";

type Size = readonly [w: number, h: number];

/** The sizes of the items in a tab of gear, as often as each comes up. */
export const GEAR: Size[] = [
  ...([
    [1, 1],
    [1, 1],
    [1, 1],
    [1, 1],
    [1, 1],
  ] as const),
  ...([
    [2, 2],
    [2, 2],
    [2, 2],
  ] as const),
  ...([
    [2, 3],
    [1, 2],
    [2, 1],
    [1, 4],
    [2, 4],
  ] as const),
];

/** Returns `count` items of random sizes in a tab with `side` cells on a side, each in the first free place, as the game adds them. */
export function filledTab(
  side: number,
  count: number,
  seed: number,
  sizes: readonly Size[] = GEAR,
): ItemPlace[] {
  const random = seededRandom(seed);
  const taken = new Array<boolean>(side * side).fill(false);
  const items: ItemPlace[] = [];
  // Counts the cells down each column, which is the order in which the game fills them
  const cellsOf = (first: number, [w, h]: Size) =>
    Array.from(
      { length: w * h },
      (_, at) => first + (at % w) * side + Math.floor(at / w),
    );
  for (let tries = 0; items.length < count && tries < 20 * count; tries++) {
    const size = sizes[Math.floor(random() * sizes.length)];
    const [w, h] = size;
    const first = taken.findIndex(
      (isTaken, at) =>
        !isTaken &&
        Math.floor(at / side) + w <= side &&
        (at % side) + h <= side &&
        cellsOf(at, size).every((cell) => !taken[cell]),
    );
    if (first === -1) continue;
    for (const cell of cellsOf(first, size)) taken[cell] = true;
    items.push({ x: Math.floor(first / side), y: first % side, w, h });
  }
  return items;
}
