import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import type { Config } from "@/web/Config";
import { setupTests } from "@specs/vitest.setup";
import { describe, expect, it } from "vitest";
import { RuIrradiatedTablet, TwoLineOneImplicitItem } from "./items";

async function isCorrupted(language: Config["language"], text: string) {
  setupTests({ language });
  await init(language);
  return parseClipboard(text)._unsafeUnwrap().isCorrupted;
}

describe("the line of a corrupted item", () => {
  // The Russian client string for it ends with a space
  it.each(["Осквернено", "Осквернено ", "Дважды осквернено"])(
    "is read in Russian: '%s'",
    async (line) => {
      const text = `${RuIrradiatedTablet.rawText}--------\n${line}\n`;

      expect(await isCorrupted("ru", text)).toBe(true);
    },
  );

  it("is read in English", async () => {
    expect(await isCorrupted("en", TwoLineOneImplicitItem.rawText)).toBe(true);
  });

  it("is missing on an item that is not corrupted", async () => {
    expect(await isCorrupted("ru", RuIrradiatedTablet.rawText)).toBe(false);
  });
});
