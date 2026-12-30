import { beforeAll, describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { CLIENT_STRINGS, init, ITEM_BY_REF, loadForLang } from "@/assets/data";
import type { DbQuery } from "@/web/background/Prices";
import {
  parseReward,
  type RewardIndex,
} from "@/web/expedition-prices/reward-names";
import {
  gameDataIndex,
  priceText,
  rewardQuery,
  rewardValue,
} from "@/web/expedition-prices/reward-price";

let index: RewardIndex;

beforeAll(async () => {
  setupTests();
  await init("en");
  index = gameDataIndex();
});

describe("rewardQuery", () => {
  it.each<[string, DbQuery | null]>([
    ["3x Divine Orb", { ns: "ITEM", name: "Divine Orb" }],
    ["1x Olroth's Saga", { ns: "ITEM", name: "Olroth's Saga" }],
    [
      "1x Warding Rune of Hollowing",
      { ns: "ITEM", name: "Warding Rune of Hollowing" },
    ],
    [
      "1x Uncut Skill Gem (Level 19)",
      { ns: "ITEM", name: "Uncut Skill Gem (Level 19)" },
    ],
    [
      "1x Thaumaturgic Flux (Level 16)",
      { ns: "ITEM", name: "Thaumaturgic Flux (Level 16)" },
    ],
    ["Skill Level 20: Rain of Blades", { ns: "GEM", name: "Rain of Blades" }],
    ["Unique Belt", null],
    ["5x Random Currency", null],
  ])("asks the price file for %s", (line, query) => {
    expect(
      rewardQuery(index, parseReward(line, CLIENT_STRINGS.EXPEDITION_REWARD)),
    ).toEqual(query);
  });

  it("asks for a unique with its base, as the price file lists it", () => {
    expect(
      rewardQuery(
        index,
        parseReward("1x Redbeak", CLIENT_STRINGS.EXPEDITION_REWARD),
      ),
    ).toEqual({
      ns: "UNIQUE",
      name: "Redbeak",
      variant: "Shortsword",
    });
  });
});

describe("rewardValue", () => {
  const priceOf = ({ name }: DbQuery) =>
    ({ "Divine Orb": 1, "Redbeak": 4 })[name];

  it.each([
    ["3x Divine Orb", { value: 3, each: false }],
    ["1,500x Divine Orb", { value: 1500, each: false }],
    ["1.5x Divine Orb", { value: 1, each: true }],
    ["DIX Divine Orb", { value: 1, each: true }],
    ["Redbeak", { value: 4, each: false }],
    ["1x Chaos Orb", null],
    ["Unique Belt", null],
  ])("values %s", (line, value) => {
    expect(
      rewardValue(
        index,
        parseReward(line, CLIENT_STRINGS.EXPEDITION_REWARD),
        priceOf,
      ),
    ).toEqual(value);
  });
});

describe("priceText", () => {
  const currencies = ({ name }: DbQuery) =>
    ({ "Chaos Orb": 0.04, "Exalted Orb": 0.004 })[name];

  it.each([
    [1500, "1500 div"],
    [60, "60 div"],
    [0.95, "1 div"],
    [0.945, "24 c"],
    [0.0381, "1 c"],
    [0.0379, "9\u200A.\u200A5 ex"],
    [0.002, "0\u200A.\u200A5 ex"],
  ])("writes %s divines as %s", (value, text) => {
    expect(priceText(value, currencies)).toBe(text);
  });

  it("uses only the currencies that the price file has", () => {
    const noChaos = (query: DbQuery) =>
      query.name === "Chaos Orb" ? undefined : currencies(query);

    expect(priceText(0.4, noChaos)).toBe("100 ex");
    expect(priceText(0.4, () => undefined)).toBe("0\u200A.\u200A4 div");
  });
});

describe("a reward in each language of the app", () => {
  // Names with a level, with brackets, and of few signs in some languages
  const REWARDS = [
    "Divine Orb",
    "Chaos Orb",
    "Greater Chaos Orb",
    "Rune of Renown",
    "Thaumaturgic Flux (Level 16)",
    "Uncut Skill Gem (Level 19)",
  ];

  it.each(["de", "fr", "es", "pt", "ru", "ja", "ko", "cmn-Hant", "en"])(
    "is found by the text that the game writes: %s",
    async (language) => {
      // One after another in one run, as when the user changes the language
      await loadForLang(language);
      const found = REWARDS.map((refName) => {
        const name = ITEM_BY_REF("ITEM", refName)?.[0].name ?? "";
        const line = CLIENT_STRINGS.EXPEDITION_REWARD.replace(
          "{0}",
          "3",
        ).replace("{1}", name);
        const reward = parseReward(line, CLIENT_STRINGS.EXPEDITION_REWARD);
        return {
          quantity: reward.quantity,
          name: rewardQuery(gameDataIndex(), reward)?.name,
        };
      });

      expect(found).toEqual(REWARDS.map((name) => ({ quantity: 3, name })));
    },
  );

  // As the game's own texts write 5,000 or 65,000 in each language
  it.each([
    ["de", "1.000"],
    ["fr", "1 000"],
    ["es", "1000"],
    ["pt", "1.000"],
    ["ru", "1 000"],
    ["ja", "1,000"],
    ["ko", "1,000"],
    ["cmn-Hant", "1,000"],
    ["en", "1,000"],
  ])("has the value of a thousand in %s", async (language, thousand) => {
    await loadForLang(language);
    const name = ITEM_BY_REF("ITEM", "Divine Orb")?.[0].name ?? "";
    const format = CLIENT_STRINGS.EXPEDITION_REWARD;
    const line = format.replace("{0}", thousand).replace("{1}", name);

    expect(
      rewardValue(gameDataIndex(), parseReward(line, format), () => 0.004),
    ).toEqual({ value: 4, each: false });
  });

  it("has no price when two items have its name, as two runes in Korean", async () => {
    await loadForLang("ko");
    const [salvaging, disintegration] = [
      "Warding Rune of Salvaging",
      "Warding Rune of Disintegration",
    ].map((refName) => ITEM_BY_REF("ITEM", refName)?.[0].name ?? "");
    const reward = parseReward(
      `1x ${salvaging}`,
      CLIENT_STRINGS.EXPEDITION_REWARD,
    );

    expect(salvaging).toBe(disintegration);
    expect(rewardQuery(gameDataIndex(), reward)).toBeNull();
  });
});
