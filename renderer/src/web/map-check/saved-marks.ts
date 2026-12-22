import type { StatMatch } from "@/assets/data/stats-by-matcher";
import type { MapCheckStat } from "./common";
import { findMark, keyOf, markTarget, newMark } from "./mark-target";

interface SavedWidgets {
  widgets: Array<Record<string, unknown>>;
}

/** The default marks before version 37, which are English stat text. */
const ENGLISH_DEFAULT_MARKS = [
  "#% maximum Player Resistances",
  "Monsters reflect #% of Physical Damage",
  "Monsters reflect #% of Elemental Damage",
  "Area contains two Unique Bosses",
];

/** Replaces each mark saved as text with a mark by key for each stat `lookup` finds, and keeps a mark it finds none for. */
export function convertTextMarks(
  marks: MapCheckStat[],
  lookup: (text: string) => StatMatch[],
): void {
  const out: MapCheckStat[] = [];
  let changed = false;
  for (const mark of marks) {
    const text = mark.ref == null ? mark.matcher : undefined;
    const found = typeof text === "string" && text ? lookup(text) : [];
    if (!found.length) {
      out.push(mark);
      continue;
    }
    changed = true;
    // findMark returns the first mark of a key, so a later mark with the same key is dropped
    for (const { stat, matcher } of found) {
      const target = markTarget(stat, matcher);
      if (!findMark(out, target)) out.push(newMark(target.key, mark.decision));
    }
  }
  if (changed) marks.splice(0, marks.length, ...out);
}

/** Modifiers whose stat has another ref on a Waystone since the game data of version 1.0. */
const WAYSTONE_REFS_48 = new Map([
  ["#% increased Gold found in Map", "#% increased Gold found in this Area"],
  ["Map contains # additional Abysses", "Map contains an additional Abyss"],
]);

function savedMarks(config: SavedWidgets): MapCheckStat[] {
  const itemCheck = config.widgets.find((w) => w.wmType === "item-check");
  const maps = itemCheck?.maps as { selectedStats?: unknown } | undefined;
  return Array.isArray(maps?.selectedStats)
    ? (maps.selectedStats as MapCheckStat[])
    : [];
}

/** Adds, after each mark of a modifier in `WAYSTONE_REFS_48`, the same mark under its ref on a Waystone. */
export function addWaystoneMarks(config: SavedWidgets): void {
  const marks = savedMarks(config);
  for (const mark of [...marks]) {
    const ref = mark.ref && WAYSTONE_REFS_48.get(mark.ref);
    if (!ref) continue;
    const added = { ...mark, ref };
    if (findMark(marks, { key: keyOf(ref, mark), texts: [] })) continue;
    marks.splice(marks.indexOf(mark) + 1, 0, added);
  }
}

/** Names the default marks of earlier versions by ref, which is their English text, so they apply in every language. */
export function nameDefaultMarksByRef(config: SavedWidgets): void {
  const marks = savedMarks(config);
  marks.forEach((mark, i) => {
    const text = mark.ref == null ? mark.matcher : undefined;
    if (text != null && ENGLISH_DEFAULT_MARKS.includes(text)) {
      marks[i] = { ref: text, decision: mark.decision };
    }
  });
}
