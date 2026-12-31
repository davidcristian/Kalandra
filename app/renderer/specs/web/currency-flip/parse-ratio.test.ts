import { describe, expect, it } from "vitest";
import type { Config } from "@/web/Config";
import { parseRatio } from "@/web/currency-flip/parse-ratio";

const ENGLISH: Array<Config["language"]> = ["en", "ko", "ja", "cmn-Hant"];
const OTHERS: Array<Config["language"]> = ["de", "es", "fr", "pt", "ru"];

describe("parseRatio", () => {
  it.each([...ENGLISH, ...OTHERS])(
    "has the wanted amount on the left, in %s",
    (language) => {
      expect(parseRatio("1:320", language)).toEqual({ want: 1, have: 320 });
      expect(parseRatio("3.75:1", language)).toEqual({ want: 3.75, have: 1 });
    },
  );

  it.each([
    ["1,250", 1250],
    ["1,234,567", 1234567],
    ["1,250.5", 1250.5],
    ["14.71", 14.71],
    ["0.5", 0.5],
  ])("reads %s where a comma is between the thousands", (text, amount) => {
    for (const language of ENGLISH) {
      expect(parseRatio(`${text}:1`, language)?.want).toBe(amount);
    }
  });

  it.each([
    ["2,04", 2.04],
    ["1.250,5", 1250.5],
    ["1,250.5", 1250.5],
    ["1.234.567", 1234567],
  ])("reads %s where a comma can be before the decimals", (text, amount) => {
    for (const language of OTHERS) {
      expect(parseRatio(`1:${text}`, language)?.have).toBe(amount);
    }
  });

  it.each<[string, Array<Config["language"]>]>([
    // A comma that looked like a point, or 1.25 with a digit more
    ["1.250", [...ENGLISH, ...OTHERS]],
    ["1,250", OTHERS],
    // A digit is missing, or the comma is a point
    ["2,04", ENGLISH],
    ["1.250,5", ENGLISH],
    ["1,2345", ENGLISH],
  ])("gives nothing for %s, which can be two numbers", (text, languages) => {
    for (const language of languages) {
      expect(parseRatio(`1:${text}`, language)).toBeNull();
      expect(parseRatio(`${text}:1`, language)).toBeNull();
    }
  });

  it.each(["320", ":230", "1:", "1:0", "1:2:3", "1:.5", "1:5.", "1..5:1", ""])(
    "gives nothing for '%s'",
    (text) => {
      expect(parseRatio(text, "en")).toBeNull();
      expect(parseRatio(text, "de")).toBeNull();
    },
  );
});
