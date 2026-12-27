import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import type { StatOrGroup } from "@/assets/data";
import { statsOfRecord } from "@/assets/data/stats-by-matcher";

const DATA_DIR = path.resolve(__dirname, "../../public/data");
const LANGUAGES = ["ru", "cmn-Hant", "ko", "ja", "de", "es", "pt", "fr"];

function refs(lang: string): string[] {
  return fs
    .readFileSync(path.join(DATA_DIR, lang, "stats.ndjson"), "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .flatMap((line) => statsOfRecord(JSON.parse(line) as StatOrGroup))
    .map((stat) => stat.ref);
}

describe("stats.ndjson", () => {
  const english = refs("en");

  it.each(LANGUAGES)("%s has a stat for each English ref", (lang) => {
    const own = new Set(refs(lang));

    expect(english.filter((ref) => !own.has(ref))).toEqual([]);
  });

  it.each(LANGUAGES)("%s has no ref that English does not have", (lang) => {
    const englishRefs = new Set(english);

    expect(refs(lang).filter((ref) => !englishRefs.has(ref))).toEqual([]);
  });
});
