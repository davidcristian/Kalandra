import { beforeAll, describe, expect, it } from "vitest";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import {
  CLIENT_STRINGS,
  GEM_NS_NAMES,
  init,
  ITEM_BY_REF,
  ITEM_BY_TRANSLATED,
  ITEM_NS_NAMES,
  loadForLang,
  UNIQUE_NS_NAMES,
} from "@/assets/data";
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

  const LANGUAGES = [
    "de",
    "fr",
    "es",
    "pt",
    "ru",
    "ja",
    "ko",
    "cmn-Hant",
    "en",
  ];

  it.each(LANGUAGES)("keeps its name and quantity: %s", async (language) => {
    await loadForLang(language);
    const names = [ITEM_NS_NAMES, UNIQUE_NS_NAMES, GEM_NS_NAMES].flatMap(
      (namesOf) => [...namesOf()],
    );
    const format = CLIENT_STRINGS.EXPEDITION_REWARD;
    const wrong = names.flatMap((name) => {
      // The same name in a row without a quantity
      const { name: expected, level } = parseReward(name, "{1}");
      return Object.entries({
        "1": 1,
        "3": 3,
        "12": 12,
        "1,000": 1000,
        "1.000": 1000,
        "1 000": 1000,
        "1000": 1000,
      }).flatMap(([written, quantity]) => {
        const line = format.replace("{0}", written).replace("{1}", name);
        const read = parseReward(line, format);
        const isRight =
          read.quantity === quantity &&
          read.name === expected &&
          read.level === level;
        return isRight ? [] : [{ line, read }];
      });
    });

    expect(names.length).toBeGreaterThan(4000);
    expect(wrong).toEqual([]);
  });

  it.each(LANGUAGES)(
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

  /** Returns the names with a colon, such as those of Zarokh's keys, and the query of each. */
  function namesWithColon() {
    return (["ITEM", "UNIQUE"] as const).flatMap((ns) => {
      const namesOf = ns === "ITEM" ? ITEM_NS_NAMES : UNIQUE_NS_NAMES;
      const names = [...new Set(namesOf())];
      return names
        .filter((name) => name.normalize("NFKC").includes(":"))
        .map((name) => {
          const { refName, unique } = present(
            ITEM_BY_TRANSLATED(ns, name)?.[0],
          );
          const variant = unique && { variant: unique.base };
          return { name, query: { ns, name: refName, ...variant } };
        });
    });
  }

  it.each(LANGUAGES)("is no gem for its colon: %s", async (language) => {
    await loadForLang(language);
    const format = CLIENT_STRINGS.EXPEDITION_REWARD;
    const names = namesWithColon();
    const read = (line: string) => {
      const reward = parseReward(line, format);
      return [reward.quantity, rewardQuery(gameDataIndex(), reward)];
    };

    expect(names.length).toBeGreaterThanOrEqual(5);
    for (const { name, query } of names) {
      const line = format.replace("{0}", "3").replace("{1}", name);
      expect(read(line), line).toEqual([3, query]);
      expect(read(name), name).toEqual([null, query]);
    }
  });

  it.each(LANGUAGES)(
    "with a colon and a wrong letter is itself or none: %s",
    async (language) => {
      await loadForLang(language);
      const index = gameDataIndex();
      const others = namesWithColon().flatMap(({ name, query }) =>
        [...name].flatMap((_, at) => {
          if (at % 3 !== 0) return [];
          const line = `${name.slice(0, at)}e${name.slice(at + 1)}`;
          const found = rewardQuery(index, parseReward(line, "{1}"));
          return found && found.name !== query.name ? [{ line, found }] : [];
        }),
      );

      expect(others).toEqual([]);
    },
  );

  it("takes no sign before a colon for the level of an item", async () => {
    await loadForLang("cmn-Hant");
    const queries = ["1", "?"].map((sign) =>
      rewardQuery(
        gameDataIndex(),
        parseReward(`1x 澤洛克的寶庫鑰${sign}：時空之物`, "{0}x {1}"),
      ),
    );

    const query = { ns: "ITEM", name: "Zarokh's Reliquary Key: Temporalis" };
    expect(queries).toEqual([query, query]);
  });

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
