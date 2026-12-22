import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import type { StatOrGroup } from "@/assets/data";
import { statsOfRecord } from "@/assets/data/stats-by-matcher";

const DATA_DIR = path.resolve(__dirname, "../../public/data");
const LANGUAGES = ["ru", "cmn-Hant", "ko", "ja", "de", "es", "pt", "fr"];

// The Traditional Chinese file is from older trade data than English:
// docs/dev/refinements/tasks/102-stat-refs-left-after-english-stat-list.md
const CMN_HANT_MISSING = [
  "#% Chance to Block",
  "#% increased Damage over Time per 100 maximum Life",
  "#% increased Decay inflicted per 100 maximum Life",
  "#% of Elemental Damage is taken from Mana before Life",
  "#% to maximum Block chance if you've Blocked a Hit with a Blocking Skill Recently",
  "Bonded: #% Surpassing chance for Slam Skills you use yourself to cause an Aftershock",
  "Bonded: #% increased Energy Shield Recharge Rate",
  "Bonded: #% increased Impale Magnitude",
  "Bonded: #% increased effects of Rage",
  "Bonded: Gain #% of Damage as Extra Cold Damage",
  "Bonded: Loads an additional bolt",
  "Bonded: Sword Skills used from Ready Stance have #% chance to be Echoed",
  "Fangs of Agnar inflicts Bleeding",
  "Grants Skill: Heart of Ice",
  "Grants Skill: Level # Accelerated Growth",
  "Grants Skill: Level # Cloak of Darkness",
  "Grants Skill: Level # Elemental Discharge",
  "Grants Skill: Level # Spirits of Solerai",
  "Grants Skill: Level # Thunderous Impact",
  "Grants Skill: Sigil of Power",
  "Inflicts Corrupted Blood equal to #% of Physical Hit Damage",
  "Maintain Ready Stance when you Parry",
  "Minions deal #% increased Damage per 100 of your maximum Life",
  "Minions have #% increased Critical Hit Chance per 100 of your maximum Life",
  "Skills which leap into the air Trigger Thunderous Impact when you land",
  "Spells which do not already consume Power Charges consume a Power Charge if able to deal #% more Damage",
  "Trigger Accelerated Growth when you Drench an enemy",
  "Trigger Elemental Discharge when you Consume Ignite",
  "Walking Calamity remains active in Werewolf and Wyvern Forms",
  "When stealing #, instead become possessed by a random Azmerian Spirit for 20 seconds",
  "When stealing #, instead gain a random Abyss Modifier for 20 seconds",
  "When stealing #, instead gain a random Rare Monster Modifier for 20 seconds",
  "When stealing #, instead gain a random Runic Modifier for 20 seconds",
  "When stealing #, instead gain a random Shrine buff for 20 seconds",
];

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

    expect(english.filter((ref) => !own.has(ref))).toEqual(
      lang === "cmn-Hant" ? CMN_HANT_MISSING : [],
    );
  });

  it.each(LANGUAGES)("%s has no ref that English does not have", (lang) => {
    const englishRefs = new Set(english);

    expect(refs(lang).filter((ref) => !englishRefs.has(ref))).toEqual([]);
  });
});
