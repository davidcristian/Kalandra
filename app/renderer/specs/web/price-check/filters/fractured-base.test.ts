import { beforeEach, describe, expect, it } from "vitest";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTestCreateOptions } from "@specs/helper";
import { FracturedSpiritAmulet, RareEmerald } from "@specs/Parser/items";
import { setupTests } from "@specs/vitest.setup";

const PSEUDO = "filters.preset_pseudo";
const BASE_ITEM = "filters.preset_base_item";

const AMULET = FracturedSpiritAmulet.rawText;
const SPIRIT = `"Countess'" (Tier: 1) }
+50(47-50) to Spirit`;
const MANA = "+134(125-149) to maximum Mana";
const DEXTERITY = `{ Suffix Modifier "of the Fox" (Tier: 6) }
+16(13-16) to Dexterity`;
const COLD = `{ Suffix Modifier "of the Penguin" (Tier: 6) }
+14(11-15)% to Cold Resistance`;

/** Returns the amulet with `added` after its last modifier. */
function withModifiers(...added: string[]): string {
  return AMULET.replace(MANA, [MANA, ...added].join("\n"));
}

/** Returns the tab that a price check of the item opens with. */
function firstTab(text: string, valuableSelected = true): string {
  const item = parseClipboard(text)._unsafeUnwrap();
  expect(item.unknownModifiers).toEqual([]);
  const { presets, active } = createPresets(item, {
    ...createTestCreateOptions(),
    valuableSelected,
  });
  expect(presets.map(({ id }) => id)).toEqual([PSEUDO, BASE_ITEM]);
  return active;
}

describe("the first tab of a fractured rare item", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it.each([
    ["two modifiers", AMULET],
    ["three modifiers", withModifiers(DEXTERITY)],
    ["item level 79", AMULET.replace("Level: 81", "Level: 79")],
  ])("is Base item with only a good fracture and %s", (_, text) => {
    expect(firstTab(text)).toBe(BASE_ITEM);
  });

  it.each([
    ["four modifiers", withModifiers(DEXTERITY, COLD)],
    ["another modifier of tier 2", AMULET.replace("(Tier: 4)", "(Tier: 2)")],
    ["another modifier of no known tier", AMULET.replace(" (Tier: 4)", "")],
    [
      "another valuable modifier of a bad tier",
      withModifiers(`{ Suffix Modifier "of Ire" (Tier: 6) }
12(10-14)% increased Critical Damage Bonus`),
    ],
    ["a fracture of tier 2", AMULET.replace("(Tier: 1)", "(Tier: 2)")],
    [
      "a fracture of tier 1 that adds little to the price",
      AMULET.replace(
        SPIRIT,
        `"of Nourishment" (Tier: 1) }
18(17-20) Life Regeneration per second`,
      ),
    ],
    [
      "a fracture that the trade site cannot search",
      AMULET.replace(
        SPIRIT,
        `"Exalted" (Tier: 1) }\n+3 to Level of all Skills`,
      ),
    ],
    ["item level 78", AMULET.replace("Level: 81", "Level: 78")],
    [
      "magic rarity",
      AMULET.replace(
        "Rarity: Rare\nCataclysm Collar\nSolar Amulet",
        "Rarity: Magic\nCountess' Solar Amulet",
      ).replace(/\{ Prefix Modifier "Mazarine[^]*(?=-{8}\nFractured)/, ""),
    ],
  ])("is Pseudo with %s", (_, text) => {
    expect(firstTab(text)).toBe(PSEUDO);
  });

  it("is Pseudo for a jewel, whose item level does not matter", () => {
    const jewel =
      RareEmerald.rawText
        .replace('Prefix Modifier "Per', 'Fractured Prefix Modifier "Per')
        .replace(
          "10(9-12)% increased Damage with Bows",
          "10(9-12)% increased Elemental Damage",
        )
        .replace(/\{ Suffix Modifier "of Alacrity"[^{]*/, "")
        .replace('"of the Woodland" (Tier: 1)', '"of the Woodland" (Tier: 3)') +
      "--------\nFractured Item\n";

    expect(firstTab(jewel)).toBe(PSEUDO);
  });

  it("is Pseudo while the estimated value is off", () => {
    expect(firstTab(AMULET, false)).toBe(PSEUDO);
  });
});
