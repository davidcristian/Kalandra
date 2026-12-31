import { describe, expect, it } from "vitest";
import {
  buildRewardIndex,
  editDistance,
  findRewardName,
  parseReward,
} from "@/web/expedition-prices/reward-names";

const ENGLISH = "{0}x {1}";

const NAMES = {
  ITEM: [
    "Chaos Orb",
    "Greater Chaos Orb",
    "Orb of Annulment",
    "Mystic Alloy",
    "Uncut Skill Gem",
    "Thaumaturgic Flux (Level 16)",
    "Thaumaturgic Flux (Level 19)",
    "Lesser Aaaa Rune",
    "Lesser Bbaa Rune",
    "Ox Idol",
    "Zarokh's Reliquary Key: Blessed Bonds",
    "Zarokh's Reliquary Key: Temporalis",
    "Legacy: Refutation",
  ],
  UNIQUE: ["Kolr's Hunt", "Temporalis"],
  GEM: ["Healing Runes", "Ixchel's Torment", "Refutation"],
};
const index = buildRewardIndex((namespace) => NAMES[namespace]);

function read(line: string): [number | null, string | null] {
  const reward = parseReward(line, ENGLISH);
  return [reward.quantity, findRewardName(index, reward)?.name ?? null];
}

describe("reading a reward", () => {
  // Lines that the text recognition of Windows read in captures of the panel
  it.each([
    ["3x Chaos Orb", 3, "Chaos Orb"],
    ["IX Greater Chaos Orb", 1, "Greater Chaos Orb"],
    ["lx Kolr•s Hunt", 1, "Kolr's Hunt"],
    ["IOx Chaos Orb", 10, "Chaos Orb"],
    ["II lx Chaos Orb", 1, "Chaos Orb"],
    ["2x Orb of Annultnent", 2, "Orb of Annulment"],
    ["IX Mystic Allov", 1, "Mystic Alloy"],
    ["DIX Chaos Orb", null, "Chaos Orb"],
    ["'x Chaos Orb", null, "Chaos Orb"],
    ["Chaos Orb", null, "Chaos Orb"],
    ["IX Uncut Skill Gem (Level 19)", 1, "Uncut Skill Gem"],
    ["IX Thaumaturgic Flux (Level 19)", 1, "Thaumaturgic Flux (Level 19)"],
    ["IX Thaumaturgic Flux (Level I6)", 1, "Thaumaturgic Flux (Level 16)"],
    ["Support: Healing Runes", null, "Healing Runes"],
    ["Skill Level 20: Refutation", null, "Refutation"],
  ])("reads %s", (line, quantity, name) => {
    expect(read(line)).toEqual([quantity, name]);
  });

  // Ox and Ix can be a quantity that was read wrong, and 3x the edge of a rune
  it.each([
    ["3x Ox Idol", 3, "Ox Idol"],
    ["IX Ox Idol", 1, "Ox Idol"],
    ["12x OX Idol", 12, "Ox Idol"],
    ["II 3x Ox Idol", 3, "Ox Idol"],
    ["DIX Ox Idol", null, "Ox Idol"],
    ["3x Ixchel's Torment", 3, "Ixchel's Torment"],
    ["lx lxchel's Torment", 1, "Ixchel's Torment"],
    ["Ix 3x Chaos Orb", 3, "Chaos Orb"],
    ["'x lx Chaos Orb", 1, "Chaos Orb"],
    ["D Ox Chaos Orb", null, "Chaos Orb"],
  ])("tells the quantity from the name in %s", (line, quantity, name) => {
    expect(read(line)).toEqual([quantity, name]);
  });

  it.each([
    ["1x Zarokh's Reliquary Key: Temporalis", "Temporalis"],
    ["1x Zarokh's Reliquary Key : Temporalis", "Temporalis"],
    ["1x Zarokh's Reliquary Key; Temporalis", "Temporalis"],
    ["1x Zarokh's Reliquary Key Temporalis", "Temporalis"],
    ["1x Zarokh•s Reliquaty Key: Temporaiis", "Temporalis"],
    ["1x Zarokh's Reliquary Key: Blessed Bonds", "Blessed Bonds"],
  ])("reads the name with a colon in %s", (line, key) => {
    expect(read(line)).toEqual([1, `Zarokh's Reliquary Key: ${key}`]);
  });

  it("reads a gem after a colon only when no name has that colon", () => {
    expect(read("1x Legacy: Refutation")).toEqual([1, "Legacy: Refutation"]);
    expect(read("Support: Refutation")).toEqual([null, "Refutation"]);
  });

  it.each([
    ["a level that no item has", "1x Thaumaturgic Flux (Level 17)"],
    ["a level that cannot be read", "1x Thaumaturgic Flux (Level ?)"],
    ["an item that needs a level without one", "1x Thaumaturgic Flux"],
    ["a reward that is no item", "5x Random Currency"],
    ["a name as close to two items", "1x Lesser Baaa Rune"],
    ["a name of fewer letters than a guess needs", "1x Orc"],
    ["an item after the colon of a gem", "Skill: Chaos Orb"],
    ["a gem with a level that cannot be read", "Skill Level ??: Refutation"],
    ["a gem with no word before the colon", "??: Refutation"],
    ["a key that no item is", "1x Zarokh's Reliquary Key: Chaos Orb"],
    ["a unique after the colon of a key", "1x Zar Rel Key: Temporalis"],
    ["an empty line", ""],
  ])("finds no name for %s", (_, line) => {
    expect(read(line)[1]).toBeNull();
  });
});

describe("the quantity of a reward in another language", () => {
  // The first part is the game's text for a reward in that language
  it.each([
    ["{0} {1}", "3 Orbe Divino", 3, "Orbe Divino"],
    ["{0} {1}", "I Orbe Divino", 1, "Orbe Divino"],
    ["{0} {1}", "Orbe Divino", null, "Orbe Divino"],
    ["{1} x{0} ", "Orbe divino x3", 3, "Orbe divino"],
    ["{1} x{0} ", "Orbe divino XI", 1, "Orbe divino"],
    ["{1} x{0} ", "Orbe divino x?", null, "Orbe divino"],
    ["{1} x{0} ", "Sangre de Xoph", null, "Sangre de Xoph"],
    ["{1} ({0})", "Божественная сфера (3)", 3, "Божественная сфера"],
    ["{1} ({0})", "Божественная сфера (З)", 3, "Божественная сфера"],
    ["{1} ({0})", "Божественная сфера (?)", null, "Божественная сфера"],
    ["{0}x {1}", "3 x 神 聖 石", 3, "神 聖 石"],
  ])("reads by %s: %s", (format, line, quantity, name) => {
    expect(parseReward(line, format)).toEqual({
      quantity,
      name,
      level: undefined,
      gem: false,
    });
  });

  it.each([
    ["{1} ({0})", "Чародейский расплав (Уровень 16) (2)", 2, 16],
    ["{0}x {1}", "2x 奇術熔劑（等級16）", 2, 16],
    ["{0}x {1}", "2x ソーマタージ・フラックス (レベル I 6)", 2, 16],
    ["{0}x {1}", "2x 마석학 유동체 (16레벨)", 2, 16],
    ["{0}x {1}", "2x 마석학 유동체 (?레벨)", 2, null],
  ])("reads the level by %s: %s", (format, line, quantity, level) => {
    expect(parseReward(line, format)).toMatchObject({ quantity, level });
  });

  it("does not take a word of the game for a misread one", () => {
    const names = ["Rune de Charge majeure", "Rune corporelle mineure"];
    const french = buildRewardIndex((ns) => (ns === "ITEM" ? names : []));
    const find = (line: string) =>
      findRewardName(french, parseReward(line, ENGLISH))?.name;

    expect(find("1x Rune de Charge mineure")).toBeUndefined();
    expect(find("1x Rune de Charge majeurc")).toBe("Rune de Charge majeure");
  });

  it("keeps brackets without a number, which Japanese has in names", () => {
    const names = ["カオスオーブ", "カオスオーブ (上級)"];
    const japanese = buildRewardIndex((ns) => (ns === "ITEM" ? names : []));
    const reward = parseReward("1x カオスオーブ (上級)", ENGLISH);

    expect(findRewardName(japanese, reward)?.name).toBe("カオスオーブ (上級)");
  });
});

describe("a quantity of a thousand or more", () => {
  const FIRST = "{0}x {1}";
  const FIRST_ALONE = "{0} {1}";
  const LAST = "{1} x{0} ";
  const BRACKETS = "{1} ({0})";

  function quantityOf(format: string, quantity: string) {
    const line = format.replace("{0}", quantity).replace("{1}", "Chaos Orb");
    const { quantity: read, name } = parseReward(line, format);
    expect(name).toBe("Chaos Orb");
    return read;
  }

  describe.each([FIRST, FIRST_ALONE, LAST, BRACKETS])("by %s", (format) => {
    it.each([
      ["1.000", 1000],
      ["1,000", 1000],
      ["1 000", 1000],
      ["1\u202F000", 1000],
      ["1\u00A0000", 1000],
      ["1000", 1000],
      ["l.OOO", 1000],
      ["1. 000", 1000],
      ["1, 500", 1500],
      ["12.345", 12345],
      ["1.234.567", 1234567],
    ])("reads %j", (written, quantity) => {
      expect(quantityOf(format, written)).toBe(quantity);
    });

    it.each(["1.5", "1.50", "12.34", "1.0000", "1.5000", "0.500", "1.000,5"])(
      "does not read %j, which is no whole number",
      (written) => {
        expect(quantityOf(format, written)).toBeNull();
      },
    );
  });

  it.each([
    [LAST, "1 500"],
    [LAST, "1500"],
    [BRACKETS, "1 500"],
    [BRACKETS, "1500"],
  ])("reads by %s %j, where no rune is beside it", (format, written) => {
    expect(quantityOf(format, written)).toBe(1500);
  });

  // The first digit can be the edge of a rune, and the quantity 500
  it.each([
    [FIRST, "1 500"],
    [FIRST, "I 500"],
    [FIRST, "DI 500"],
    [FIRST, "1500"],
    [FIRST_ALONE, "1 500"],
    [FIRST_ALONE, "1 IOO"],
    [FIRST_ALONE, "1500"],
  ])("does not read by %s %j, which can be 500", (format, written) => {
    expect(quantityOf(format, written)).toBeNull();
  });

  it.each(["1. 5", "1.2 50", "1 .500"])(
    "does not take the end of %j for the quantity",
    (written) => {
      expect(quantityOf(FIRST, written)).toBeNull();
    },
  );

  it.each([
    ["' 500", 500],
    ["II 1.500", 1500],
    ["II 5000", 5000],
  ])("leaves out the edge of a rune in %j", (written, quantity) => {
    expect(quantityOf(FIRST, written)).toBe(quantity);
  });
});

describe("the level of a gem", () => {
  it.each([
    ["Skill Level 20: Refutation", 20],
    ["Skill Level 2O: Refutation", 20],
    ["Skill Level ??: Refutation", null],
    ["Skill: Refutation", undefined],
    ["Support: Healing Runes", undefined],
    ["Gemme de soutien : Runes", undefined],
    ["スキルレベル 20：雷", 20],
  ])("reads %s", (line, level) => {
    expect(parseReward(line, ENGLISH)).toMatchObject({ level, gem: true });
  });
});

describe("editDistance", () => {
  it("counts the letters to add, remove or change", () => {
    expect(editDistance("alloy", "alloy")).toBe(0);
    expect(editDistance("allov", "alloy")).toBe(1);
    expect(editDistance("annultnent", "annulment")).toBe(2);
    expect(editDistance("", "orb")).toBe(3);
  });
});
