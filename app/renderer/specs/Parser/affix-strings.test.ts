import { describe, expect, it } from "vitest";
import { parseAffixStrings } from "@/parser/Parser";

describe("parseAffixStrings", () => {
  it.each([
    ["[Fire] Damage", "Fire Damage"],
    ["to [Resistances|Fire Resistance]", "to Fire Resistance"],
    ["[Attack] and [Spell|Spells]", "Attack and Spells"],
    ["[Fire|] Damage", "Fire Damage"],
    ["no markup", "no markup"],
  ])("reads %s as %s", (text, expected) => {
    expect(parseAffixStrings(text)).toBe(expected);
  });

  it.each([
    ["[Cold [Fire|Fire Damage]", "[Cold Fire Damage"],
    ["[Cold|Ice [Fire] Damage", "[Cold|Ice Fire Damage"],
    ["[[[", "[[["],
  ])(
    "leaves an opening bracket without its closing one in %s",
    (text, expected) => {
      expect(parseAffixStrings(text)).toBe(expected);
    },
  );
});
