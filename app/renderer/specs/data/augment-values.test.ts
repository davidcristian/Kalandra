import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import type { AugmentLineData, BaseType } from "@/assets/data";

const DATA_DIR = path.resolve(__dirname, "../../public/data");
const LANGUAGES = ["en", "ru", "cmn-Hant", "ko", "ja", "de", "es", "pt", "fr"];

/** Returns the lines of each augment on each kind of item, without those the trade site does not have. */
function effects(lang: string): AugmentLineData[][] {
  return fs
    .readFileSync(path.join(DATA_DIR, lang, "items.ndjson"), "utf8")
    .split("\n")
    .filter((line) => line.includes('"augment"'))
    .flatMap((line) => {
      const { augment = [] } = JSON.parse(line) as BaseType;
      const lines = augment.filter(({ tradeId }) => tradeId);
      return Object.values(
        Object.groupBy(lines, ({ categories }) => categories.join()),
      );
    })
    .filter((lines) => lines !== undefined);
}

function numbers(text: string): number {
  return text.split("#").length - 1;
}

describe("the values of the augment lines", () => {
  it.each(LANGUAGES)(
    "has a value for each number of the lines of an augment in the %s data",
    (lang) => {
      const several = effects(lang).filter((lines) => lines.length > 1);
      const wrong = several.filter((lines) => {
        const count = lines.reduce(
          (sum, { string }) => sum + Math.max(1, numbers(string)),
          0,
        );
        return lines.some(({ values }) => values.length !== count);
      });

      expect(several.length).toBeGreaterThan(0);
      expect(wrong).toEqual([]);
    },
  );
});
