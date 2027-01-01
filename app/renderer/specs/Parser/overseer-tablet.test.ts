import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { createTestCreateOptions } from "@specs/helper";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { CLIENT_STRINGS, init, ITEM_BY_REF } from "@/assets/data";
import { parseClipboard } from "@/parser";
import type { Config } from "@/web/Config";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { OVERSEER_TABLET_LINES } from "./overseer-tablet-lines";

// The tablet of a bug report
const RARE_TABLET = `Item Class: Tablet
Rarity: Rare
Empyrean Liturgy
Overseer Tablet
--------
Item Level: 82
--------
{ Implicit Modifier }
Empowers the Map Boss of a Map
10 uses remaining
--------
{ Prefix Modifier "Abounding" (Tier: 1) }
Map has 16(15-20)% increased Monster Rarity
{ Prefix Modifier "Brimming" (Tier: 1) }
Map has 34(25-35)% increased number of Rare Monsters
{ Suffix Modifier "of Compartments" (Tier: 1) }
Map contains 2(1-2) additional Strongboxes \u2014 Unscalable Value
{ Suffix Modifier "of Pathways" (Tier: 1) }
27(18-30)% increased Quantity of Waystones dropped by Map Bosses
--------
Can be used in a personal Map Device to add modifiers to a Map.
`;

// The tablet of another bug report, with the lowest roll of the modifier
const LOWEST_ROLL = `Item Class: Tablet
Rarity: Rare
Cosmic Incitement
Overseer Tablet
--------
Item Level: 81
--------
{ Implicit Modifier }
Empowers the Map Boss of a Map
10 uses remaining
--------
{ Prefix Modifier "Challenger's" (Tier: 1) }
Monsters have 14(10-15)% increased Effectiveness
{ Prefix Modifier "Bountiful" (Tier: 1) }
26(25-35)% increased Gold found in Map
{ Suffix Modifier "of Compartments" (Tier: 1) }
Map contains an additional Strongbox \u2014 Unscalable Value
{ Suffix Modifier "of the Cartographer" (Tier: 1) }
31(30-40)% increased Quantity of Waystones found in Map
--------
Can be used in a personal Map Device to add modifiers to a Map.
--------
Note: ~b/o 14 vaal
`;

// Composed: no copy with the normal modifier exists here
const PATHWAYS = /\{ Suffix Modifier "of Pathways"[^]*?(?=\n--------)/;
const NORMAL_STRONGBOX = `{ Suffix Modifier "of the Antiquarian" (Tier: 1) }
Map contains an additional Strongbox`;
const BOTH_STRONGBOXES = RARE_TABLET.replace(PATHWAYS, NORMAL_STRONGBOX);

// The trade ids of the normal modifiers and of those for powerful map bosses, which are suffixes
const STATS = [
  [
    "strongbox",
    { side: "suffix", normal: "stat_3240183538", boss: "stat_3040603554" },
  ],
  [
    "shrine",
    { side: "suffix", normal: "stat_1468737867", boss: "stat_3042527515" },
  ],
  [
    "essence",
    { side: "prefix", normal: "stat_395808938", boss: "stat_2162684861" },
  ],
  [
    "azmeriSpirit",
    { side: "prefix", normal: "stat_358129101", boss: "stat_775597083" },
  ],
] as const;
const [[, STRONGBOX]] = STATS;

async function load(language: Config["language"]) {
  setupTests({ language });
  await init(language);
}

const withoutType = (tradeId: string) => tradeId.replace("explicit.", "");

/** Returns the trade ids of the filters for the explicit modifiers, with the lowest value that each searches. */
function searched(text: string) {
  const item = parseClipboard(text)._unsafeUnwrap();
  expect(item.unknownModifiers).toEqual([]);
  const [{ stats }] = createPresets(item, createTestCreateOptions()).presets;
  return stats
    .filter(({ tradeId }) => tradeId[0].startsWith("explicit."))
    .map(({ tradeId, roll }) => [...tradeId.map(withoutType), roll?.min]);
}

/** Builds an advanced copy in the loaded language, without the lines that the parser does not need. */
function tablet(mods: Array<{ header: string; line: string }>, base: string) {
  const { ITEM_CLASS, RARITY, RARITY_RARE, ITEM_LEVEL } = CLIENT_STRINGS;
  const lines = mods.flatMap(({ header, line }) => [`{ ${header} }`, line]);
  return `${ITEM_CLASS}Tablet
${RARITY}${RARITY_RARE}
Empyrean Liturgy
${present(ITEM_BY_REF("ITEM", base))[0].name}
--------
${ITEM_LEVEL}82
--------
${lines.join("\n")}
`;
}

/** Returns the trade ids of each stat that the parser reads. */
function readIds(text: string) {
  const item = parseClipboard(text)._unsafeUnwrap();
  expect(item.unknownModifiers).toEqual([]);
  return item.statsByType.map(({ stat }) =>
    stat.trade.ids?.explicit.map(withoutType),
  );
}

describe("an Overseer Tablet", () => {
  beforeEach(async () => {
    await load("en");
  });

  it.each([
    ["highest", RARE_TABLET, 2],
    ["lowest", LOWEST_ROLL, 1],
  ])(
    "is searched by the Strongboxes of powerful map bosses at the %s roll",
    (_, text, min) => {
      const found = searched(text);

      expect(found).toHaveLength(4);
      expect(found).toContainEqual([STRONGBOX.boss, min]);
    },
  );

  it("with both Strongbox modifiers is searched by each of them", () => {
    const found = searched(BOTH_STRONGBOXES);

    expect(found).toHaveLength(4);
    expect(found).toContainEqual([STRONGBOX.boss, 2]);
    expect(found).toContainEqual([STRONGBOX.normal, 1]);
  });

  it("without the names of its modifiers is searched by the Strongboxes of powerful map bosses", () => {
    const text = BOTH_STRONGBOXES.replace(/ "[^"]+" \(Tier: 1\)/g, "");

    expect(text).toContain("{ Suffix Modifier }");
    expect(searched(text)).toHaveLength(3);
    expect(searched(text)).toContainEqual([STRONGBOX.boss, 3]);
  });
});

describe("the modifiers of an Overseer Tablet that share a line", () => {
  it("have their lines here for every language with game data", () => {
    const data = path.join(__dirname, "../../public/data");
    const languages = fs
      .readdirSync(data)
      .filter((folder) =>
        fs.existsSync(path.join(data, folder, "stats.ndjson")),
      );

    expect(
      OVERSEER_TABLET_LINES.map(({ language }) => language).sort(),
    ).toEqual(languages.sort());
  });

  it.each(OVERSEER_TABLET_LINES)(
    "get a stat each in $language",
    async ({ language, prefix, suffix, ...pairs }) => {
      await load(language);

      const found = STATS.map(([kind, { side }]) => {
        const { normal, boss } = pairs[kind];
        const header = side === "prefix" ? prefix : suffix;
        const mods = [
          { header: header.replace("{0}", normal[0]), line: normal[1] },
          { header: suffix.replace("{0}", boss[0]), line: boss[1] },
        ];
        return {
          overseer: readIds(tablet(mods, "Overseer Tablet")),
          ritual: readIds(tablet(mods.slice(0, 1), "Ritual Tablet")),
        };
      });

      expect(found).toEqual(
        STATS.map(([, { normal, boss }]) => ({
          overseer: [[normal], [boss]],
          ritual: [[normal]],
        })),
      );
    },
  );
});
