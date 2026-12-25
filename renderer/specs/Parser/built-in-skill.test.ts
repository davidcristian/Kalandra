import { beforeEach, describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { ModifierType } from "@/parser/modifiers";
import { RareAmphoraTrap } from "./items";

describe("the skill that every trap grants", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("is left out, and the skill of the trap's base is kept", () => {
    const item = parseClipboard(RareAmphoraTrap.rawText)._unsafeUnwrap();

    expect(item.unknownModifiers).toEqual([]);
    expect(
      item.statsByType
        .filter(({ type }) => type === ModifierType.Skill)
        .map(({ stat }) => stat.ref),
    ).toEqual(["Grants Skill: Level # Release Toxins"]);
  });
});
