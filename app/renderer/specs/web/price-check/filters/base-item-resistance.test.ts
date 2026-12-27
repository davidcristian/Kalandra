import { beforeEach, describe, expect, it } from "vitest";
import { createTestCreateOptions } from "@specs/helper";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";

const TOTAL = "#% total Elemental Resistance";
const COLD = "#% to Cold Resistance";
const COLD_AND_CHAOS = "#% to Cold and Chaos Resistances";
const ENERGY_SHIELD = "#% increased Energy Shield";

// The game's item text has this character, and the dash check allows it only in items.ts
const DASH = "\u2014";
const COLD_35 = `{ Suffix Modifier "of the Polar Bear" (Tier: 3) ${DASH} Elemental, Cold, Resistance }
+35(31-35)% to Cold Resistance`;
const COLD_45 = `{ Suffix Modifier "of the Ice" (Tier: 1) ${DASH} Elemental, Cold, Resistance }
+45(41-45)% to Cold Resistance`;
const HYBRID = `{ Suffix Modifier "of the Test" (Tier: 1) ${DASH} Elemental, Cold, Chaos, Resistance }
+15(11-15)% to Cold and Chaos Resistances`;

function robe(suffix: string, rarity = "Magic\nIncandescent Vile Robe") {
  return `Item Class: Body Armours
Rarity: ${rarity}
--------
Energy Shield: 312 (augmented)
--------
Requires: Level 65, 157 Int
--------
Item Level: 82
--------
{ Prefix Modifier "Incandescent" (Tier: 1) ${DASH} Energy Shield }
100(92-100)% increased Energy Shield
${suffix}
`;
}

const SAPPHIRE_RING = `Item Class: Rings
Rarity: Magic
Sapphire Ring of the Polar Bear
--------
Requires: Level 60
--------
Item Level: 82
--------
{ Implicit Modifier ${DASH} Elemental, Cold, Resistance }
+25(20-30)% to Cold Resistance
--------
${COLD_35}
`;

function baseItem(text: string) {
  const item = parseClipboard(text)._unsafeUnwrap();
  const { presets } = createPresets(item, createTestCreateOptions());
  const { filters, stats } = present(
    presets.find(({ id }) => id === "filters.preset_base_item"),
  );
  const rows = stats.map((filter) => ({
    ref: filter.statRef,
    tag: filter.tag,
    min: filter.roll?.min,
    on: !filter.disabled,
    hidden: filter.hidden !== undefined,
  }));
  const [and] = createTradeRequest(filters, stats, item).query.stats;
  return { rows, searched: and.filters };
}

describe("the resistance of a magic item in the Base item tab", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("is the total of every element, and the single one is hidden", () => {
    expect(baseItem(robe(COLD_35)).rows).toEqual([
      { ref: ENERGY_SHIELD, tag: "explicit", min: 98, on: true, hidden: false },
      { ref: TOTAL, tag: "pseudo", min: 34, on: false, hidden: false },
      { ref: COLD, tag: "explicit", min: 34, on: false, hidden: true },
    ]);
  });

  it("is searched by its total alone when its tier turns it on", () => {
    const { searched } = baseItem(robe(COLD_45));

    expect(
      searched.filter(({ id }) => id !== "explicit.stat_4015621042"),
    ).toEqual([
      {
        id: "pseudo.pseudo_total_elemental_resistance",
        value: { min: 44 },
        disabled: false,
      },
      expect.objectContaining({
        id: "explicit.stat_4220027924",
        disabled: true,
      }),
    ]);
  });

  it("adds the resistance of the base, which the trade site counts too", () => {
    const { rows } = baseItem(SAPPHIRE_RING);

    expect(rows.find(({ ref }) => ref === TOTAL)?.min).toBe(58);
    expect(rows).toContainEqual({
      ref: COLD,
      tag: "implicit",
      min: 24,
      on: true,
      hidden: false,
    });
  });

  it("keeps the filter of a modifier with chaos resistance", () => {
    const { rows } = baseItem(robe(HYBRID));

    expect(rows.map(({ ref }) => ref)).toEqual([ENERGY_SHIELD, COLD_AND_CHAOS]);
  });

  it("stays a single one on a rare item", () => {
    const { rows } = baseItem(robe(COLD_45, "Rare\nDoom Shell\nVile Robe"));

    expect(rows.map(({ ref }) => ref)).not.toContain(TOTAL);
    expect(rows).toContainEqual(
      expect.objectContaining({ ref: COLD, on: true, hidden: false }),
    );
  });
});
