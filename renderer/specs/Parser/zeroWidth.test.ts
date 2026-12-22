import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { setupTests } from "@specs/vitest.setup";
import { beforeEach, describe, expect, it } from "vitest";
import { RareItem } from "./items";

const ZERO_WIDTH_SPACE = "\u200b";

// Built by hand: the Portuguese stat data has two zero-width spaces before "adicional"
const portugueseRing = (gap: string) =>
  [
    "Classe do Item: Anéis",
    "Raridade: Raro",
    "Laço da Praga",
    "Anel de Rubi",
    "--------",
    "Nível do Item: 80",
    "--------",
    '{ Modificador de Sufixo "do Teste" (Nível: 1) }',
    `Perda de vida ${gap}adicional causada por Sangue Corrompido aumentada em 20%`,
  ].join("\n");

function parsed(text: string) {
  const item = parseClipboard(text)._unsafeUnwrap();
  return {
    refs: item.newMods.flatMap((mod) => mod.stats.map((s) => s.stat.ref)),
    unknown: item.unknownModifiers.map((mod) => mod.text),
    rawText: item.rawText,
  };
}

describe("zero-width spaces", () => {
  beforeEach(setupTests);

  it("are ignored anywhere in the copied text", async () => {
    await init("en");
    const text = RareItem.rawText;
    const marked = text
      .split("\n")
      .map(
        (line) =>
          ZERO_WIDTH_SPACE + line.replaceAll(" ", ` ${ZERO_WIDTH_SPACE}`),
      )
      .join("\n");

    expect(parsed(marked)).toEqual(parsed(text));
  });

  it.each([
    ["with", ZERO_WIDTH_SPACE.repeat(2)],
    ["without", ""],
  ])(
    "in the stat data do not stop a line %s them from matching",
    async (_, gap) => {
      await init("pt");

      expect(parsed(portugueseRing(gap))).toMatchObject({
        refs: ["#% increased additional Life Loss from Corrupted Blood"],
        unknown: [],
      });
    },
  );
});
