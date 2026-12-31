/** Divides the cells of a grid into items, so that each cell is in exactly one of them. */

import { type ItemPlace, MAX_HEIGHTS } from "./picture-items";
import type { GridSize } from "./stash-grid";

/** The sizes that an item can have. */
const SIZES = MAX_HEIGHTS.flatMap((highest, w) =>
  Array.from({ length: highest }, (_, at) => ({ w, h: at + 1 })),
);
const WIDEST = MAX_HEIGHTS.length - 1;

interface Division {
  cost: number;
  /** The place that starts at the first free cell, and the division of the cells after it. */
  place?: ItemPlace;
  rest?: Division;
}

/** Returns the places that cover each used cell once, an optional one at most once, and no other, with the least sum of their costs. */
export function divideCells(
  isUsed: (x: number, y: number) => boolean,
  { columns, rows }: GridSize,
  costOf: (place: ItemPlace) => number,
  isOptional: (x: number, y: number) => boolean = () => false,
): ItemPlace[] {
  const total = columns * rows;
  const used = Array.from({ length: total }, (_, cell) =>
    isUsed(Math.floor(cell / rows), cell % rows),
  );
  const optional = Array.from(
    { length: total },
    (_, cell) =>
      !used[cell] && isOptional(Math.floor(cell / rows), cell % rows),
  );
  const isOpen = used.map((isNeeded, cell) => isNeeded || optional[cell]);
  /** The places that start at each cell, each with a bit for every cell of it, counted down each column from there. */
  const startingAt = isOpen.map((isStart, cell) => {
    const x = Math.floor(cell / rows);
    const y = cell % rows;
    if (!isStart) return [];
    return SIZES.flatMap(({ w, h }) => {
      if (x + w > columns || y + h > rows) return [];
      const steps = Array.from(
        { length: w * h },
        (_, at) => (at % w) * rows + Math.floor(at / w),
      );
      if (!steps.every((step) => isOpen[cell + step])) return [];
      const bits = steps.reduce((sum, step) => sum | (1 << step), 0);
      const place = { x, y, w, h };
      return [{ place, bits, cost: costOf(place) }];
    });
  });

  const known = new Map<number, Division>();
  /** `coveredFrom` has a bit for each cell from this one on that an earlier place covers. */
  const divide = (from: number, coveredFrom: number): Division => {
    let cell = from;
    let covered = coveredFrom;
    while (cell < total && (covered & 1 || !isOpen[cell])) {
      cell += 1;
      covered >>>= 1;
    }
    if (cell >= total) return { cost: 0 };
    const key = cell * 2 ** (WIDEST * rows) + covered;
    const earlier = known.get(key);
    if (earlier) return earlier;

    let best: Division = optional[cell]
      ? divide(cell + 1, covered >>> 1)
      : { cost: Infinity };
    for (const { place, bits, cost } of startingAt[cell]) {
      if (covered & bits) continue;
      const rest = divide(cell + 1, (covered | bits) >>> 1);
      if (cost + rest.cost < best.cost) {
        best = { cost: cost + rest.cost, place, rest };
      }
    }
    known.set(key, best);
    return best;
  };

  const places: ItemPlace[] = [];
  let next: Division | undefined = divide(0, 0);
  while (next?.place) {
    places.push(next.place);
    next = next.rest;
  }
  return places;
}
