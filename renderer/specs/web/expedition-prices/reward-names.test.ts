import { describe, expect, it } from "vitest";
import {
  buildRewardIndex,
  editDistance,
  findRewardName,
  parseReward,
} from "@/web/expedition-prices/reward-names";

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
  const reward = parseReward(line);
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

describe("the level of a gem", () => {
  it.each([
    ["Skill Level 20: Refutation", 20],
    ["Skill Level 2O: Refutation", 20],
    ["Skill Level ??: Refutation", null],
    ["Skill: Refutation", undefined],
    ["Support: Healing Runes", undefined],
  ])("reads %s", (line, level) => {
    expect(parseReward(line)).toMatchObject({ level, gem: true });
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
