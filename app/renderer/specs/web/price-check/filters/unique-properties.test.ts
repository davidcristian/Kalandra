import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { createTestCreateOptions } from "@specs/helper";
import {
  Greentusk,
  HighRollUnique,
  KeystoneUniqueLine,
  NormalShield,
  RareDagger,
  TwoImplicitItem,
  UniqueItem,
} from "@specs/Parser/items";
import { init as initData } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { init as initI18n } from "@/web/i18n";
import FilterModifier from "@/web/price-check/filters/FilterModifier.vue";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { FilterTag } from "@/web/price-check/filters/interfaces";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";
import { enableHighRolls } from "@/web/stash-prices/high-rolls";

const CONST_ROLL = "filters.hide_const_roll";
const PDPS = "item.physical_dps";
const SPEED = "item.aps";
const CRIT = "item.crit";
const INCREASED_DAMAGE = "#% increased Physical Damage";
const ARMOUR = "item.armour";
const EVASION = "item.evasion_rating";
const SHIELD = "item.energy_shield";
const BLOCK = "item.block";
const WARD = "item.runic_ward";

const withLastLine = (text: string, line: string) =>
  `${text.trimEnd()}\n--------\n${line}\n`;

/** No spec has the text of a unique with these stats, so this changes the damage lines of a real one. */
const withElementalDamage = (physicalLine: string, modifier: string) =>
  HighRollUnique.rawText
    .replace(/Physical Damage: .*\n/, physicalLine)
    .replace(
      "298(200-300)% increased Physical Damage",
      `${modifier}\nAdds 100(90-110) to 300(280-320) Lightning Damage`,
    );

/** No spec has the text of a unique shield, so this gives a real normal one a unique's name and modifiers. */
const UniqueTarge = NormalShield.rawText
  .replace(
    "Rarity: Normal\nPolished Targe",
    "Rarity: Unique\nArvil's Wheel\nHardwood Targe",
  )
  .replace(
    "Note: ~b/o 1 aug",
    "{ Unique Modifier }\n30(20-40)% increased Block chance\n" +
      "{ Unique Modifier }\n45(40-60)% increased Armour and Evasion",
  );

function check(text: string, options: { defaultAllSelected?: boolean } = {}) {
  const item = parseClipboard(text)._unsafeUnwrap();
  const { presets } = createPresets(item, {
    ...createTestCreateOptions(),
    ...options,
  });
  expect(presets).toHaveLength(1);
  const [{ filters, stats }] = presets;
  const find = (id: string) =>
    stats.find(({ tradeId, statRef }) => tradeId[0] === id || statRef === id);
  return {
    item,
    stats,
    find,
    filter: (id: string) => present(find(id)),
    enabled: () =>
      stats.filter(({ disabled }) => !disabled).map(({ statRef }) => statRef),
    search: () => createTradeRequest(filters, stats, item).query,
  };
}

beforeAll(async () => {
  setupTests();
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  await initData("en");
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("the property filters of a unique weapon", () => {
  it("are off beside the filters of its modifiers, with the range of its rolls", () => {
    const { filter } = check(HighRollUnique.rawText);

    expect(filter(PDPS)).toMatchObject({
      disabled: true,
      roll: { value: 503, min: 488, bounds: { min: 351, max: 511 } },
    });
    expect(filter(PDPS).hidden).toBeUndefined();
    expect(filter(SPEED)).toMatchObject({
      disabled: true,
      roll: { value: 1.69, min: 1.67, bounds: { min: 1.56, max: 1.71 } },
    });
    expect(filter(SPEED).hidden).toBeUndefined();
    expect(filter(INCREASED_DAMAGE)).toMatchObject({
      disabled: true,
      roll: { min: 288 },
    });
    expect(filter(INCREASED_DAMAGE).hidden).toBeUndefined();
  });

  it("are hidden when no roll of the unique changes them", () => {
    const { filter } = check(
      HighRollUnique.rawText
        .replace("298(200-300)%", "298%")
        .replace("21(12-22)%", "21%"),
    );

    for (const id of [PDPS, SPEED, CRIT]) {
      expect(filter(id), id).toMatchObject({
        disabled: true,
        hidden: CONST_ROLL,
      });
    }
  });

  it("are not in the search until the user turns them on", () => {
    const { filter, search } = check(HighRollUnique.rawText);
    expect(search().filters.equipment_filters).toBeUndefined();

    filter(PDPS).disabled = false;
    expect(search().filters.equipment_filters?.filters).toEqual({
      pdps: { min: 488 },
    });
  });

  it("do not count when a unique has too few rolls to leave its filters off", () => {
    const threeRolls = Greentusk.rawText.replace(
      "+13(10-20) to Dexterity\n",
      "",
    );

    expect(check(threeRolls).enabled()).toEqual([
      "Parried lasts for an additional # second",
      "Adds # to # Physical Damage",
      "#% increased Attack Speed",
    ]);
    expect(check(Greentusk.rawText).enabled()).toEqual([]);
  });

  it("turn on with the others when all filters start enabled", () => {
    const { filter } = check(HighRollUnique.rawText, {
      defaultAllSelected: true,
    });

    expect(filter(PDPS).disabled).toBe(false);
    expect(filter(INCREASED_DAMAGE).disabled).toBe(false);
    expect(filter(CRIT).disabled).toBe(true);
  });

  it("are left out while the unique is unidentified", () => {
    const unidentified = withLastLine(
      Greentusk.rawText.slice(0, Greentusk.rawText.indexOf("{ Unique")),
      "Unidentified",
    ).replace("--------\n--------", "--------");
    const { item, find } = check(unidentified);

    expect(item.isUnidentified).toBe(true);
    expect(item.weaponPHYSICAL).toBe(26);
    expect(find(PDPS)).toBeUndefined();
  });

  it("name each damage type of a weapon with two", () => {
    const { filter } = check(
      withElementalDamage(
        "Physical Damage: 187-310 (augmented)\nLightning Damage: 100-300 (augmented)\n",
        "298(200-300)% increased Physical Damage",
      ),
    );

    expect(filter("item.elemental_dps").roll?.value).toBe(338);
    expect(filter(PDPS).roll?.value).toBe(503);
    expect(filter("item.total_dps")).toMatchObject({
      disabled: true,
      roll: { value: 841 },
    });
  });

  it("count no physical damage for a weapon without any", () => {
    const { find, filter } = check(
      withElementalDamage(
        "Lightning Damage: 100-300 (augmented)\n",
        "No Physical Damage",
      ),
    );

    expect(find(PDPS)).toBeUndefined();
    expect(filter("item.elemental_dps").roll).toMatchObject({
      value: 338,
      min: 330,
    });
    expect(filter("item.total_dps").roll).toMatchObject({
      value: 338,
      min: 330,
    });
  });
});

describe("the property filters of a unique armour piece", () => {
  it("are off beside the filters of its modifiers, with the range of its rolls", () => {
    const { filter } = check(KeystoneUniqueLine.rawText);

    expect(filter(EVASION)).toMatchObject({
      disabled: true,
      roll: { value: 75, min: 74, bounds: { min: 74, max: 82 } },
    });
    expect(filter(EVASION).hidden).toBeUndefined();
    expect(filter(SHIELD)).toMatchObject({
      disabled: true,
      roll: { value: 38, min: 37, bounds: { min: 36, max: 45 } },
    });
    expect(filter(SHIELD).hidden).toBeUndefined();
    expect(filter("# to Evasion Rating").hidden).toBeUndefined();
    expect(filter("# to maximum Energy Shield").hidden).toBeUndefined();
  });

  it("are not in the search until the user turns them on", () => {
    const { filter, search } = check(UniqueItem.rawText);
    expect(search().filters.equipment_filters).toBeUndefined();

    filter(SHIELD).disabled = false;
    expect(search().filters.equipment_filters?.filters).toEqual({
      es: { min: 52 },
    });
  });

  it("do not count when a unique has too few rolls to leave its filters off", () => {
    const threeRolls = UniqueItem.rawText.replace(
      "+5% to Maximum Lightning",
      "+5(3-6)% to Maximum Lightning",
    );

    expect(check(threeRolls).enabled()).toEqual([
      "#% increased Energy Shield",
      "#% to Lightning Resistance",
      "#% to Maximum Lightning Resistance",
    ]);
  });

  it("stay off when the stash prices turn on the high rolls", () => {
    const { stats, enabled } = check(
      UniqueTarge.replace("45(40-60)", "60(40-60)"),
    );

    expect(enableHighRolls(stats)).toBe(true);
    expect(enabled()).toContain("#% increased Armour and Evasion");
    expect(enabled()).not.toContain("Armour: #");
  });

  it("name the armour, evasion and block chance of a shield", () => {
    const { filter } = check(UniqueTarge);

    expect(filter(ARMOUR)).toMatchObject({
      disabled: true,
      roll: { value: 85, bounds: { min: 82, max: 95 } },
    });
    expect(filter(EVASION)).toMatchObject({
      disabled: true,
      roll: { value: 76, bounds: { min: 74, max: 85 } },
    });
    expect(filter(BLOCK)).toMatchObject({
      disabled: true,
      roll: { value: 25, bounds: { min: 23, max: 27 } },
    });
  });

  it("name the runic ward", () => {
    const { filter } = check(
      KeystoneUniqueLine.rawText
        .replace("Evasion Rating: 63", "Runic Ward: 60\nEvasion Rating: 63")
        .replace("+13(10-20) to Strength", "+40(30-50) to maximum Runic Ward"),
    );

    expect(filter(WARD)).toMatchObject({
      disabled: true,
      roll: { value: 60, bounds: { min: 50, max: 70 } },
    });
  });

  it("are hidden when no roll of the unique changes them", () => {
    const { filter } = check(
      UniqueTarge.replace("30(20-40)%", "30%").replace("45(40-60)%", "45%"),
    );

    for (const id of [ARMOUR, EVASION, BLOCK]) {
      expect(filter(id), id).toMatchObject({
        disabled: true,
        hidden: CONST_ROLL,
      });
    }
  });

  it.each([
    [
      "has no line for it",
      UniqueItem.rawText.replace(
        "Energy Shield: 44 (augmented)\n--------\n",
        "",
      ),
    ],
    [
      "has none of it",
      UniqueItem.rawText
        .replace("Energy Shield: 44 (augmented)", "Energy Shield: 0")
        .replace("56(50-70)% increased", "100% reduced"),
    ],
    [
      "is unidentified",
      withLastLine(
        UniqueItem.rawText.slice(
          0,
          UniqueItem.rawText.indexOf("--------\n{ Unique"),
        ),
        "Unidentified",
      ),
    ],
  ])("leave out a defence when the unique %s", (_, text) => {
    expect(check(text).find(SHIELD)).toBeUndefined();
  });

  it("are left out of a unique belt", () => {
    const { stats } = check(
      TwoImplicitItem.rawText.replace(
        /Rarity: Rare\n.*\n.*\n/,
        "Rarity: Unique\nBirthright Buckle\nWide Belt\n",
      ),
    );

    expect(stats.length).toBeGreaterThan(0);
    expect(stats.filter(({ tag }) => tag === FilterTag.Property)).toEqual([]);
  });
});

describe("the quality in the property filters of a unique", () => {
  /** The value of a filter, and the quality that its row names, if any. */
  async function shown(text: string, id: string) {
    const { item, filter } = check(text);
    const app = createSSRApp(FilterModifier, {
      filter: filter(id),
      item,
      showSources: false,
    }).use(await initI18n("en"));
    const html = await renderToString(app);
    return [filter(id).roll?.value, /Q \d+%/.exec(html)?.[0]];
  }
  const withQuality = (text: string, percent: number) =>
    text.replace(/--------\n/, `--------\nQuality: +${percent}% (augmented)\n`);

  it.each([
    [PDPS, HighRollUnique.rawText, 503, 419],
    [SHIELD, UniqueItem.rawText, 52, 44],
    [ARMOUR, UniqueTarge, 85, 71],
    [EVASION, UniqueTarge, 76, 64],
  ])(
    "of %s is 20%, or the unique's own when higher",
    async (id, text, raised, own) => {
      expect(await shown(text, id)).toEqual([raised, "Q 20%"]);
      expect(await shown(withQuality(text, 20), id)).toEqual([own, "Q 20%"]);
      expect(await shown(withQuality(text, 25), id)).toEqual([own, "Q 25%"]);
      for (const state of ["Corrupted", "Mirrored", "Sanctified"]) {
        const locked = withLastLine(withQuality(text, 10), state);
        expect(await shown(locked, id), state).toEqual([own, undefined]);
      }
    },
  );

  it("does not change the block chance", async () => {
    expect(await shown(UniqueTarge, BLOCK)).toEqual([25, undefined]);
    expect(await shown(withQuality(UniqueTarge, 20), BLOCK)).toEqual([
      25,
      undefined,
    ]);
  });
});

it("leaves the DPS filter of a rare weapon on", () => {
  const item = parseClipboard(RareDagger.rawText)._unsafeUnwrap();
  const [pseudo] = createPresets(item, createTestCreateOptions()).presets;

  const dps = pseudo.stats.find(({ tradeId }) => tradeId[0] === PDPS);
  expect(dps?.disabled).toBe(false);
});
