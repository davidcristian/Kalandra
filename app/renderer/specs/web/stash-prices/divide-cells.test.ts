import { describe, expect, it } from "vitest";
import { divideCells } from "@/web/stash-prices/divide-cells";
import type { ItemPlace } from "@/web/stash-prices/picture-items";

const SIZE = { columns: 5, rows: 4 };
const show = ({ x, y, w, h }: ItemPlace) => `${x},${y} ${w}x${h}`;

describe("the division of the cells into items", () => {
  it("covers each used cell once and no other, whatever the costs are", () => {
    const isUsed = (x: number, y: number) => (x * 3 + y * 5) % 7 !== 0;
    for (let seed = 1; seed <= 20; seed++) {
      const places = divideCells(isUsed, SIZE, ({ x, y, w, h }) =>
        Math.sin(seed * (x + 7 * y + 31 * w + 57 * h)),
      );
      const covered = places.flatMap(({ x, y, w, h }) =>
        Array.from(
          { length: w * h },
          (_, at) => `${x + (at % w)},${y + Math.floor(at / w)}`,
        ),
      );
      const used = Array.from({ length: 20 }, (_, at) => [
        at % 5,
        Math.floor(at / 5),
      ])
        .filter(([x, y]) => isUsed(x, y))
        .map(([x, y]) => `${x},${y}`);
      expect(covered.sort()).toEqual(used.sort());
    }
  });

  it("takes the least sum, also when the cheapest place is not in it", () => {
    const costs: Record<string, number> = {
      "0,0 1x2": 0,
      "0,2 1x1": 9,
      "0,0 1x1": 2,
      "0,1 1x2": 2,
    };
    const places = divideCells(
      (x, y) => x === 0 && y < 3,
      SIZE,
      (place) => costs[show(place)] ?? 20,
    );

    expect(places.map(show)).toEqual(["0,0 1x1", "0,1 1x2"]);
  });

  it("has no places without used cells", () => {
    expect(
      divideCells(
        () => false,
        SIZE,
        () => 1,
      ),
    ).toEqual([]);
  });
});
