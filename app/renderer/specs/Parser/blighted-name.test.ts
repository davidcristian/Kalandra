import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { withoutBlight } from "@/parser/blighted-name";
import type { Config } from "@/web/Config";
import { setupTests } from "@specs/vitest.setup";
import { describe, expect, it } from "vitest";
import { RuIrradiatedTablet, RuNormalIrradiatedTablet } from "./items";

async function loadLanguage(language: Config["language"]) {
  setupTests({ language });
  await init(language);
}

describe("an item whose name starts with the word for a Blighted map", () => {
  it.each([
    ["rare", RuIrradiatedTablet],
    ["normal", RuNormalIrradiatedTablet],
  ])("is found when it is %s (ru)", async (_, expected) => {
    await loadLanguage("ru");

    const item = parseClipboard(expected.rawText)._unsafeUnwrap();

    expect(item.info.refName).toBe(expected.info.refName);
    expect(item.category).toBe(expected.category);
    expect(item.rarity).toBe(expected.rarity);
  });
});

describe("withoutBlight", () => {
  it.each([
    ["ru", "Заражённая карта", "карта"],
    ["ru", "Разорённая Скверной карта", "карта"],
    ["ru", "Blighted Map", "Map"],
    ["en", "Blight-ravaged Map", "Map"],
  ] as const)(
    "takes the word off a map (%s, %s)",
    async (language, name, map) => {
      await loadLanguage(language);

      expect(withoutBlight(name)).toBe(map);
    },
  );

  it("keeps a name without the word", async () => {
    await loadLanguage("en");

    expect(withoutBlight("Waystone (Tier 14)")).toBe("Waystone (Tier 14)");
  });
});
