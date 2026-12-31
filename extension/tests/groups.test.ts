import { describe, expect, it } from "vitest";
import { type Group, splitGroup } from "../src/groups.ts";

describe("the parts of a group", () => {
  it.each<[string, Group, number]>([
    ["item levels", { category: "jewel", levels: [1, 100] }, 12],
    ["stack sizes", { category: "currency" }, 14],
  ])("are one more than its typical %s, for any count", (_, group, most) => {
    const parts = splitGroup(group, 1_000_000);
    expect(parts).toHaveLength(most);
    expect(splitGroup(group, Number.MAX_SAFE_INTEGER)).toEqual(parts);
  });

  it("are more for a higher count", () => {
    const partsOf = (total: number) =>
      splitGroup({ category: "currency" }, total).map(({ stacks }) => stacks);
    expect(partsOf(130)).toEqual([
      [1, 4],
      [5, 5000],
    ]);
    expect(partsOf(270)).toEqual([
      [1, 2],
      [3, 4],
      [5, 13],
      [14, 5000],
    ]);
  });
});
