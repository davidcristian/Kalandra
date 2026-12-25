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
  ],
  UNIQUE: ["Kolr's Hunt"],
  GEM: ["Healing Runes", "Refutation"],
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

  it.each([
    ["a level that no item has", "1x Thaumaturgic Flux (Level 17)"],
    ["a level that cannot be read", "1x Thaumaturgic Flux (Level ?)"],
    ["an item that needs a level without one", "1x Thaumaturgic Flux"],
    ["a reward that is no item", "5x Random Currency"],
    ["a name as close to two items", "1x Lesser Baaa Rune"],
    ["a name of fewer letters than a guess needs", "1x Orc"],
    ["an item after the colon of a gem", "Skill: Chaos Orb"],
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
