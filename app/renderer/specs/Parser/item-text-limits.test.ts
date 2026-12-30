import fs from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  init,
  ITEM_BY_REF,
  ITEMS_ITERATOR,
  type BaseType,
  type StatOrGroup,
} from "@/assets/data";
import { statsOfRecord } from "@/assets/data/stats-by-matcher";
import { parseClipboard, type ItemCategory, type ParsedItem } from "@/parser";
import {
  LONGEST_ITEM_TEXT,
  LONGEST_MAGIC_NAME,
  LONGEST_REQUIREMENTS,
  MOST_AUGMENT_STATS,
  MOST_SOCKETS,
  MOST_STAT_LINES,
  MOST_UNKNOWN_MODIFIERS,
} from "@/parser/item-text-limits";
import { ModifierType } from "@/parser/modifiers";
import { getMaxSockets } from "@/parser/Parser";
import { linesToStatStrings } from "@/parser/stat-translations";
import { createTestItem } from "@specs/helper";
import { setupTests } from "@specs/vitest.setup";
import { ArmourHighValueRareItem, MagicItem, NormalItem } from "./items";

const DATA_DIR = path.resolve(__dirname, "../../public/data");
const LANGUAGES = ["en", "ru", "cmn-Hant", "ko", "ja", "de", "es", "pt", "fr"];

// One line of each of 13 body armour augments; no item of the game has sockets for so many
const AUGMENTS = [
  [
    "Atziri's Soul Core of Vitality",
    "1% increased Maximum Life for each Corrupted Item Equipped",
  ],
  ["Adept Rune", "+9 to Dexterity"],
  ["Amanamu's Gaze", "+2 to Armour per 1 Spirit"],
  ["Astrid's Creativity", "Can have 1 additional Crafted Modifiers"],
  [
    "Atmohua's Soul Core of Retreat",
    "40% increased Energy Shield from Equipped Focus",
  ],
  ["Body Rune", "+60 to maximum Life"],
  ["Carved Majesty", "+3 to Spirit per Idol socketed in your Equipment"],
  [
    "Carved Mischief",
    "200% increased Stun Threshold if you've been Stunned Recently",
  ],
  ["Charging Rune", "12% increased Runic Ward Regeneration Rate"],
  [
    "Citaqualotl's Thesis",
    "You Recoup 50% of Damage taken by your Offerings as Life",
  ],
  ["Craiceann's Rune of Recovery", "30% increased Energy Shield Recharge Rate"],
  ["Craiceann's Rune of Warding", "-50% increased effect of Curses on you"],
  ["Desert Rune", "+14% to Fire Resistance"],
];

function parsed(text: string) {
  return parseClipboard(text)._unsafeUnwrap();
}

/** Returns the item text with one part replaced, which must be in it. */
function withPart(text: string, part: string, replacement: string): string {
  expect(text).toContain(part);
  return text.replace(part, replacement);
}

function armourWith(augments: string[][]): string {
  return withPart(
    ArmourHighValueRareItem.rawText,
    "54% increased Armour, Evasion and Energy Shield (rune)",
    augments.map(([, line]) => `${line} (rune)`).join("\n"),
  );
}

function augmentStats(item: ParsedItem) {
  return item.statsByType.filter(({ type }) => type === ModifierType.Augment);
}

function augmentLines(item: BaseType) {
  return (item.augment ?? []).filter(
    ({ string, tradeId }) => tradeId && !string.startsWith("Bonded"),
  );
}

/** Returns different stat lines of the augments in the item data, each with one number and one line. */
function differentAugmentLines(count: number): string[][] {
  const lines = new Map<string, string[]>();
  for (const item of ITEMS_ITERATOR('"augment"')) {
    for (const { string, values } of augmentLines(item)) {
      if (!/^[^#\n]*#[^#\n]*$/.test(string)) continue;
      const text = string.replace("#", String(values[0]));
      if (!lines.has(string)) lines.set(string, [item.refName, text]);
    }
  }
  return [...lines.values()].slice(0, count);
}

/** Returns the category of an item in the data, which a unique has from its base. */
function categoryOf(item: BaseType): ItemCategory | undefined {
  const base = item.unique ? ITEM_BY_REF("ITEM", item.unique.base)?.[0] : item;
  return base?.craftable?.category;
}

/** Returns the most stats that one augment gives to an item of each category. */
function mostStatsOfOneAugment(items: BaseType[]): Map<ItemCategory, number> {
  const most = new Map<ItemCategory, number>();
  for (const item of items) {
    const categories = augmentLines(item).flatMap((line) => line.categories);
    for (const category of new Set(categories)) {
      const stats = categories.filter((other) => other === category).length;
      most.set(category, Math.max(stats, most.get(category) ?? 0));
    }
  }
  return most;
}

/** Returns every text that the lines are joined into, when only those that `isStat` accepts are stats. */
function joinedTexts(lines: string[], isStat: (text: string) => boolean) {
  const texts: string[] = [];
  const reader = linesToStatStrings(lines);
  let next = reader.next();
  while (!next.done) {
    texts.push(next.value.string);
    next = reader.next(isStat(next.value.string));
  }
  return { texts, unread: next.value };
}

function numbered(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `line ${index + 1}`);
}

function lineCount(text: string): number {
  return text.split("\n").length;
}

describe("the limits of the item text", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("parses an item text of exactly the longest length", () => {
    const text = `${NormalItem.rawText}--------\n`.padEnd(
      LONGEST_ITEM_TEXT,
      "x",
    );

    expect(text).toHaveLength(LONGEST_ITEM_TEXT);
    expect(parsed(text).info.refName).toBe("Divine Crown");
  });

  it("joins a bounded number of texts from lines that match no stat", () => {
    const lines = numbered(2 * MOST_STAT_LINES);

    const { texts, unread } = joinedTexts(lines, () => false);

    expect(Math.max(...texts.map(lineCount))).toBe(MOST_STAT_LINES);
    expect(texts.length).toBeLessThanOrEqual(lines.length * MOST_STAT_LINES);
    expect(unread).toEqual(lines);
  });

  it("joins the most lines a stat can have into one text", () => {
    const lines = numbered(MOST_STAT_LINES + 1);
    const stat = lines.slice(1).join("\n");

    const { unread } = joinedTexts(lines, (text) => text === stat);

    expect(unread).toEqual(["line 1"]);
  });

  it.each(LANGUAGES)("has no stat of more lines in the %s data", (lang) => {
    const texts = fs
      .readFileSync(path.join(DATA_DIR, lang, "stats.ndjson"), "utf8")
      .split("\n")
      .filter((line) => line.trim() !== "")
      .flatMap((line) => statsOfRecord(JSON.parse(line) as StatOrGroup))
      .flatMap((stat) => stat.matchers)
      .flatMap(({ string, advanced }) => [string, advanced ?? ""]);

    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter((text) => lineCount(text) > MOST_STAT_LINES)).toEqual(
      [],
    );
  });

  it("finds the augment of each of many augment stats, one for each socket", () => {
    const item = parsed(
      withPart(
        armourWith(AUGMENTS),
        "Sockets: S S S",
        `Sockets: ${"S ".repeat(MOST_SOCKETS)}`,
      ),
    );

    expect(augmentStats(item)).toHaveLength(AUGMENTS.length);
    expect(item.augmentSockets?.augments.map((a) => a?.refName)).toEqual(
      AUGMENTS.slice(0, MOST_SOCKETS).map(([refName]) => refName),
    );
  });

  it("has no item with more augment stats in the data", () => {
    const items = [...ITEMS_ITERATOR("")];
    const mostStats = mostStatsOfOneAugment(items);
    const possible = items.map((info) => {
      const category = categoryOf(info);
      const sockets = getMaxSockets({ ...createTestItem(), info, category });
      // A corrupted item can have one socket more
      const stats = category && sockets ? mostStats.get(category) : undefined;
      return { item: info.refName, stats: (sockets + 1) * (stats ?? 0) };
    });

    expect(possible.some(({ stats }) => stats > 0)).toBe(true);
    expect(possible.filter(({ stats }) => stats > MOST_AUGMENT_STATS)).toEqual(
      [],
    );
  });

  it("leaves the augments of more augment stats undetermined", () => {
    const lines = differentAugmentLines(MOST_AUGMENT_STATS + 1);

    const item = parsed(armourWith(lines));

    expect(augmentStats(item)).toHaveLength(MOST_AUGMENT_STATS + 1);
    expect(item.unknownModifiers).toEqual([]);
    expect(item.augmentSockets).toEqual({
      empty: 0,
      current: 3,
      normal: 2,
      augments: [null, null, null],
    });
  });

  it("keeps the first lines that match no stat and logs how many it drops", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const lines = numbered(MOST_UNKNOWN_MODIFIERS + 2);

    const item = parsed(
      withPart(
        ArmourHighValueRareItem.rawText,
        "103(101-110)% increased Armour",
        lines.join("\n"),
      ),
    );

    expect(item.unknownModifiers.map(({ text }) => text)).toEqual(
      lines.slice(0, MOST_UNKNOWN_MODIFIERS),
    );
    expect(warn.mock.calls).toEqual([["Dropped lines that match no stat:", 2]]);
  });

  it("counts no more than the most sockets", () => {
    const line = `Sockets: ${"S ".repeat(MOST_SOCKETS + 1)}`;

    const item = parsed(
      withPart(ArmourHighValueRareItem.rawText, "Sockets: S S S", line),
    );

    expect(item.augmentSockets?.current).toBe(MOST_SOCKETS);
    expect(item.augmentSockets?.augments).toHaveLength(MOST_SOCKETS);
  });

  it("reads a requirements line up to its longest length", () => {
    const start = "Requires: Level 65, ".padEnd(LONGEST_REQUIREMENTS);

    const item = parsed(
      withPart(
        ArmourHighValueRareItem.rawText,
        "Requires: Level 65, 121 (unmet) Str",
        `${start}121 (unmet) Str`,
      ),
    );

    expect(item.requires).toEqual({ level: 65, str: 0, dex: 0, int: 0 });
  });

  it("looks for the base type of a magic item up to the longest name", () => {
    const named = (prefix: string) =>
      parseClipboard(
        withPart(MagicItem.rawText, "Crackling Temple", `${prefix} Temple`),
      ).map((item) => item.info.refName);
    const room = LONGEST_MAGIC_NAME - " Temple Maul".length;

    expect(named("x".repeat(room))._unsafeUnwrap()).toBe("Temple Maul");
    expect(named("x".repeat(room + 1))._unsafeUnwrapErr()).toBe("item.unknown");
  });

  it("ends the condition of a name's markup at its first >", () => {
    const named = (name: string) =>
      parseClipboard(
        withPart(NormalItem.rawText, "Superior Divine Crown", name),
      ).map((item) => item.info.refName);

    expect(
      named("<if:MS>{Divine Crown}<elif:FS>{Paper Crown}")._unsafeUnwrap(),
    ).toBe("Divine Crown");
    expect(named("<if:MS>x>{Divine Crown}")._unsafeUnwrapErr()).toBe(
      "item.unknown",
    );
  });
});
