import { beforeAll, describe, expect, it } from "vitest";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { ModifierType } from "@/parser/modifiers";
import { createPresets } from "@/web/price-check/filters/create-presets";
import { createTradeRequest } from "@/web/price-check/trade/pathofexile-trade";
import { createTestCreateOptions } from "@specs/helper";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { Headhunter } from "./items";

const SPIRIT =
  "When stealing Slow Resistant, instead become possessed by a random Azmerian Spirit for 20 seconds";
const shrineBuff = (name: string) =>
  `When stealing ${name}, instead gain a random Shrine buff for 20 seconds`;

/** Headhunter with another enchantment, and the enchantment's part of the default search. */
function check(line: string) {
  const text = Headhunter.rawText.replace(SPIRIT, line);
  const item = parseClipboard(text)._unsafeUnwrap();
  const [{ filters, stats }] = createPresets(
    item,
    createTestCreateOptions(),
  ).presets;
  const enchantment = stats.filter(({ tag }) => tag === "enchant");
  return {
    item,
    enchantment,
    groups: createTradeRequest(filters, enchantment, item).query.stats,
  };
}

beforeAll(async () => {
  setupTests();
  await init("en");
});

describe("the enchantment of a corrupted Headhunter", () => {
  it("is an enchant modifier with the name of the monster modifier", () => {
    const { item, enchantment } = check(SPIRIT);
    const [modifier] = item.newMods;

    expect(item.info.refName).toBe("Headhunter");
    expect(item.unknownModifiers).toEqual([]);
    expect(modifier.info.type).toBe(ModifierType.Enchant);
    expect(modifier.stats.map(({ stat }) => stat.ref)).toEqual([
      SPIRIT.replace("Slow Resistant", "#"),
    ]);
    expect(enchantment.map(({ text }) => text)).toEqual([SPIRIT]);
  });

  it.each([
    [SPIRIT, "enchant.stat_4029996157", 32],
    [shrineBuff("Hasted"), "enchant.stat_1263439668", 4],
    [shrineBuff("Prevents Recovery Above 50%"), "enchant.stat_1263439668", 45],
  ])("is searched by its number: %s", (line, id, number) => {
    const { item, groups } = check(line);

    expect(item.unknownModifiers).toEqual([]);
    expect(groups).toEqual([
      {
        type: "and",
        filters: [{ id, value: { min: number, max: number }, disabled: false }],
      },
    ]);
  });

  it("is searched by both numbers of a name that two monster modifiers have", () => {
    const { groups } = check(shrineBuff("Shroud Walker"));
    const either = present(groups.find(({ type }) => type === "count"));

    expect(either.value).toEqual({ min: 1 });
    expect(either.filters.map(({ value }) => value)).toEqual([
      { min: 52, max: 52 },
      { min: 69, max: 69 },
    ]);
  });
});
