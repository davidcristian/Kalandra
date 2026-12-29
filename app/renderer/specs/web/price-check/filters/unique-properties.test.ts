import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { createTestCreateOptions } from "@specs/helper";
import { Greentusk, HighRollUnique, RareDagger } from "@specs/Parser/items";
import { init as initData } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { init as initI18n } from "@/web/i18n";
import FilterModifier from "@/web/price-check/filters/FilterModifier.vue";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";

const CONST_ROLL = "filters.hide_const_roll";
const PDPS = "item.physical_dps";
const SPEED = "item.aps";
const CRIT = "item.crit";
const INCREASED_DAMAGE = "#% increased Physical Damage";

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

describe("the quality in the DPS filter", () => {
  /** The value of the Physical DPS filter, and whether its row shows the Q 20% label. */
  async function shown(text: string) {
    const { item, filter } = check(text);
    const app = createSSRApp(FilterModifier, {
      filter: filter(PDPS),
      item,
      showSources: false,
    }).use(await initI18n("en"));
    const html = await renderToString(app);
    return [filter(PDPS).roll?.value, html.includes("Q 20%")];
  }
  const withQuality = (percent: number) =>
    HighRollUnique.rawText.replace(
      "Physical Damage",
      `Quality: +${percent}% (augmented)\nPhysical Damage`,
    );

  it("is 20% for a unique that can still gain quality", async () => {
    expect(await shown(HighRollUnique.rawText)).toEqual([503, true]);
    expect(await shown(withQuality(20))).toEqual([419, true]);
  });

  it.each(["Corrupted", "Mirrored"])(
    "is the quality of the unique itself when it is %s",
    async (state) => {
      expect(await shown(withLastLine(HighRollUnique.rawText, state))).toEqual([
        419,
        false,
      ]);
    },
  );
});

it("leaves the DPS filter of a rare weapon on", () => {
  const item = parseClipboard(RareDagger.rawText)._unsafeUnwrap();
  const [pseudo] = createPresets(item, createTestCreateOptions()).presets;

  const dps = pseudo.stats.find(({ tradeId }) => tradeId[0] === PDPS);
  expect(dps?.disabled).toBe(false);
});
