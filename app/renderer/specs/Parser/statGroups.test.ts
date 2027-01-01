import { init } from "@/assets/data";
import type { Stat, StatGroup, StatMatch } from "@/assets/data";
import { ItemCategory, ItemRarity } from "@/parser";
import { statMatchForLine } from "@/parser/match-stats";
import { ModifierType } from "@/parser/modifiers";
import type { StatLineItem } from "@/parser/stat-groups";
import { setupTests } from "@specs/vitest.setup";
import { beforeAll, describe, expect, it } from "vitest";

const LINE = "# to Armour";

function member(id: string, types = ["explicit"], advanced?: string): Stat {
  const ids = Object.fromEntries(types.map((t) => [t, [`${t}.${id}`]]));
  return {
    ref: LINE,
    better: 1,
    matchers: [{ string: LINE, advanced }],
    trade: { ids },
  };
}

beforeAll(async () => {
  setupTests();
  await init("en");
});

function matchesOf(group: StatGroup): StatMatch[] {
  return group.stats.map((stat) => ({
    stat,
    matcher: stat.matchers[0],
    group,
  }));
}

function idsFor(
  group: StatGroup,
  item: StatLineItem,
  type = ModifierType.Explicit,
) {
  return statMatchForLine(matchesOf(group), LINE, type, item)?.stat.trade.ids;
}

const WITH_MOD: StatGroup = {
  resolve: {
    strat: "with-mod",
    test: [{ base: "Tablet A", mod: "of X" }, null],
  },
  stats: [member("boss"), member("normal")],
};

describe("a stat group with the select strategy", () => {
  const group: StatGroup = {
    resolve: { strat: "select", test: ["ARMOUR", "Unique", "Tablet A", null] },
    stats: ["local", "unique", "tablet", "global"].map((id) => member(id)),
  };

  it.each<[string, StatLineItem, string]>([
    ["category", { category: ItemCategory.Helmet }, "local"],
    ["rarity", { rarity: ItemRarity.Unique }, "unique"],
    ["base name", { refName: "Tablet A" }, "tablet"],
    ["fallback", { category: ItemCategory.Ring }, "global"],
    ["fallback without an item", {}, "global"],
  ])("picks the stat by %s", (_, item, id) => {
    expect(idsFor(group, item)).toEqual({ explicit: [`explicit.${id}`] });
  });

  it("tests the category before the rarity", () => {
    const item = { category: ItemCategory.Helmet, rarity: ItemRarity.Unique };

    expect(idsFor(group, item)).toEqual({ explicit: ["explicit.local"] });
  });

  it("picks the only stat with an id of the type on any item", () => {
    const implicit: StatGroup = {
      resolve: { strat: "select", test: ["ARMOUR", null] },
      stats: [member("local"), member("global", ["explicit", "implicit"])],
    };

    expect(
      idsFor(
        implicit,
        { category: ItemCategory.Helmet },
        ModifierType.Implicit,
      ),
    ).toMatchObject({ implicit: ["implicit.global"] });
  });

  it("picks no stat for an item that no test accepts", () => {
    const noFallback: StatGroup = {
      resolve: { strat: "select", test: ["Body Armour", "Gloves"] },
      stats: [member("body"), member("gloves")],
    };

    expect(idsFor(noFallback, { category: ItemCategory.Ring })).toBeUndefined();
  });
});

describe("a stat group with another strategy", () => {
  it("filters by category, then by the text without an advanced copy", () => {
    const group: StatGroup = {
      resolve: { strat: "filter", test: ["Jewel", null] },
      stats: [
        member("random", ["explicit"], "# to Armour(A-Z)"),
        member("named"),
      ],
    };

    expect(idsFor(group, { category: ItemCategory.Jewel })).toEqual({
      explicit: ["explicit.random"],
    });
    expect(idsFor(group, { category: ItemCategory.Helmet })).toEqual({
      explicit: ["explicit.named"],
    });
  });

  it("tests the category only for the modifier type that only-type names", () => {
    const types = ["explicit", "rune"];
    const group: StatGroup = {
      resolve: { strat: "only-type", test: [{ rune: "Body Armour" }, null] },
      stats: [member("rune-on-body", types), member("other", types)],
    };
    const body = { category: ItemCategory.BodyArmour };

    expect(idsFor(group, body, ModifierType.Augment)).toMatchObject({
      rune: ["rune.rune-on-body"],
    });
    expect(idsFor(group, body, ModifierType.AddedAugment)).toMatchObject({
      rune: ["rune.rune-on-body"],
    });
    expect(idsFor(group, body)).toMatchObject({ explicit: ["explicit.other"] });
    expect(
      idsFor(group, { category: ItemCategory.Helmet }, ModifierType.Augment),
    ).toMatchObject({ rune: ["rune.other"] });
  });

  it("picks the stat of the item that with-ref names", () => {
    const group: StatGroup = {
      resolve: { strat: "with-ref", test: ["Visage", "Vestige"] },
      stats: [member("visage"), member("vestige")],
    };

    expect(idsFor(group, { refName: "Vestige" })).toEqual({
      explicit: ["explicit.vestige"],
    });
    expect(idsFor(group, { refName: "Other" })).toBeUndefined();
  });

  it.each([
    ["the base and the name", { refName: "Tablet A", modName: "of X" }, "boss"],
    ["the base without a name", { refName: "Tablet A" }, "boss"],
    ["another name", { refName: "Tablet A", modName: "of Y" }, "normal"],
    ["another base", { refName: "Tablet B", modName: "of X" }, "normal"],
    ["no item", {}, "normal"],
  ])("picks the stat of with-mod by %s", (_, item, id) => {
    expect(idsFor(WITH_MOD, item)).toEqual({ explicit: [`explicit.${id}`] });
  });

  it("does not pick the only stat with the text when with-mod names another modifier", () => {
    const [match] = matchesOf(WITH_MOD);
    const pick = (modName: string) =>
      statMatchForLine([match], LINE, ModifierType.Explicit, {
        refName: "Tablet A",
        modName,
      });

    expect(pick("of X")).toBe(match);
    expect(pick("of Y")).toBeUndefined();
  });

  it("merges the ids of trivial-merge and leaves the data unchanged", () => {
    const group: StatGroup = {
      resolve: { strat: "trivial-merge" },
      stats: [member("a"), member("b", ["explicit", "rune"])],
    };

    expect(idsFor(group, {})).toEqual({
      explicit: ["explicit.a", "explicit.b"],
      rune: ["rune.b"],
    });
    expect(group.stats[0].trade.ids).toEqual({ explicit: ["explicit.a"] });
  });
});
