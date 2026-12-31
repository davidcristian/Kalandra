import { beforeAll, describe, expect, it } from "vitest";
import { init, ITEM_BY_REF } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { ModifierType } from "@/parser/modifiers";
import { setupTests } from "@specs/vitest.setup";
import { EssenceOfTheSanguar, WandOfTheSanguar } from "./items";

beforeAll(async () => {
  setupTests();
  await init("en");
});

describe("an item that the trade site lists for exchange", () => {
  it.each([
    ["Bat Idol", "bat-idol"],
    ["Bloodbound Essence", "bloodbound-essence"],
    ["Bloodstone of Sevira", "bloodstone-of-sevira"],
    ["Essence of the Sanguar", "essence-of-the-sanguar"],
    ["Lesser Charging Rune", "lesser-charging-rune"],
    ["Mark of Silas", "mark-of-silas"],
    ["Starlit Ore", "starlit-ore"],
    ["Zarokh's Reliquary Key: Blessed Bonds", "blessed-bonds"],
    ["Zarokh's Reliquary Key: Sandstorm Visage", "sandstorm-visage"],
    ["Zarokh's Reliquary Key: Sekhema's Resolve", "sekhemas-resolve"],
  ])("is in the item data: %s", (refName, tradeTag) => {
    const records = ITEM_BY_REF("ITEM", refName);

    expect(records?.map((record) => record.tradeTag)).toEqual([tradeTag]);
    expect(records?.[0].icon).toMatch(/^https:\/\/web\.poecdn\.com\//);
  });

  it("is read from its copied text", () => {
    const item = parseClipboard(EssenceOfTheSanguar.rawText)._unsafeUnwrap();

    expect(item.info.refName).toBe(EssenceOfTheSanguar.info.refName);
    expect(item.info.tradeTag).toBe("essence-of-the-sanguar");
    expect(item.category).toBe(EssenceOfTheSanguar.category);
    expect(item.stackSize).toEqual(EssenceOfTheSanguar.stackSize);
  });
});

it("reads the modifier that Essence of the Sanguar adds to a wand", () => {
  const item = parseClipboard(WandOfTheSanguar.rawText)._unsafeUnwrap();
  const calc = item.statsByType.find(
    ({ stat }) => stat.ref === "Empowered Spells are Corrupting",
  );

  expect(item.unknownModifiers).toEqual([]);
  expect(calc?.type).toBe(ModifierType.Explicit);
  expect(calc?.stat.trade.ids?.explicit).toEqual(["explicit.stat_1027907703"]);
});
