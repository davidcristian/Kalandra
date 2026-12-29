import { beforeEach, describe, expect, it, vi } from "vitest";
import { HighRollUnique } from "@specs/Parser/items";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import {
  FilterTag,
  type StatFilter,
} from "@/web/price-check/filters/interfaces";
import { enableHighRolls } from "@/web/stash-prices/high-rolls";

const prices = vi.hoisted(() => ({ value: 0.01 as number | null }));
vi.mock("@/web/background/Prices", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePoeninja: () => ({
    findPriceByQuery: () =>
      prices.value === null ? null : { primaryValue: prices.value },
  }),
}));

/** Returns a filter whose roll is `value` of 0 to 100, where more is better, or less with `isLessBetter`. */
function roll(value: number, isLessBetter = false): StatFilter {
  return {
    tradeId: [],
    statRef: "",
    text: "",
    tag: FilterTag.Explicit,
    sources: [],
    disabled: true,
    roll: {
      value,
      min: isLessBetter ? undefined : value,
      max: isLessBetter ? value : undefined,
      default: { min: value, max: value },
      bounds: { min: 0, max: 100 },
      dp: false,
      isNegated: false,
    },
  };
}

const enabled = (filters: StatFilter[]) =>
  filters.map(({ disabled }) => !disabled);

describe("enableHighRolls", () => {
  it.each([
    [[roll(90)], [true]],
    [[roll(10, true)], [true]],
    [
      [roll(95), roll(5)],
      [true, false],
    ],
    [
      [roll(95), roll(92), roll(50), roll(5), roll(5)],
      [true, true, false, false, false],
    ],
    [
      [roll(95), { ...roll(95), tag: FilterTag.Property }],
      [true, false],
    ],
  ])("turns on only the high rolls: %#", (filters, expected) => {
    expect(enableHighRolls(filters)).toBe(true);
    expect(enabled(filters)).toEqual(expected);
  });

  it.each([
    ["no roll", []],
    ["a roll just below the limit", [roll(89)]],
    ["a high value where less is better", [roll(95, true)]],
    ["one high roll of three", [roll(100), roll(50), roll(50)]],
    ["a fixed roll", [{ ...roll(95), roll: undefined }]],
    ["a hidden filter", [{ ...roll(95), hidden: "filters.hide_const_roll" }]],
    [
      "the sum of rolls, such as DPS",
      [{ ...roll(95), tag: FilterTag.Property }],
    ],
  ])("turns on nothing for %s", (_, filters) => {
    expect(enableHighRolls(filters)).toBe(false);
    expect(enabled(filters)).not.toContain(true);
  });
});

describe("the price of a unique without a search", () => {
  const withoutSearch = async (text: string) => {
    const { priceWithoutSearch } = await import(
      "@/web/stash-prices/price-item"
    );
    return priceWithoutSearch(parseClipboard(text)._unsafeUnwrap(), "Standard");
  };

  beforeEach(async () => {
    prices.value = 0.01;
    setupTests();
    await init("en");
  });

  it("is left to a search when its rolls are high", async () => {
    expect(await withoutSearch(HighRollUnique.rawText)).toBeUndefined();
  });

  it("comes from the price file when they are not", async () => {
    const usual = HighRollUnique.rawText.replace(
      "298(200-300)",
      "250(200-300)",
    );
    expect(await withoutSearch(usual)).toMatchObject({
      status: "priced",
      value: 0.01,
      source: "price-file",
    });
  });
});
