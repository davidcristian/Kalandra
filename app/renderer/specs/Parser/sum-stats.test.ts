import { describe, expect, it } from "vitest";
import type { Stat } from "@/assets/data";
import type { ParsedModifier } from "@/parser/advanced-mod-desc";
import { ModifierType, sumStatsByModType } from "@/parser/modifiers";

const REF = "Map contains an additional Shrine";

function modifier(id: string, type = ModifierType.Explicit): ParsedModifier {
  const matcher = { string: REF, value: 1 };
  const stat: Stat = {
    ref: REF,
    better: 1,
    matchers: [matcher],
    trade: { ids: { explicit: [`explicit.${id}`] } },
  };
  const roll = { value: 1, min: 1, max: 1, dp: false, unscalable: true };
  return {
    info: { type, tags: [] },
    stats: [{ stat, translation: matcher, roll }],
  };
}

const summed = (...mods: ParsedModifier[]) =>
  sumStatsByModType(mods).map(({ stat, sources }) => [
    stat.trade.ids?.explicit[0],
    sources.length,
  ]);

describe("the stats of an item", () => {
  it("keep two stats with the same ref apart", () => {
    expect(summed(modifier("normal"), modifier("boss"))).toEqual([
      ["explicit.normal", 1],
      ["explicit.boss", 1],
    ]);
  });

  it("have one stat for two modifiers with it, also of another explicit type", () => {
    expect(
      summed(modifier("normal"), modifier("normal", ModifierType.Fractured)),
    ).toEqual([["explicit.normal", 2]]);
  });
});
