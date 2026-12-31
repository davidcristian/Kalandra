import type { Config } from "@/web/Config";

/** A market ratio: how much of the wanted item for how much of the other. */
export interface Ratio {
  want: number;
  have: number;
}

/** The languages that write 1,234.5 and never 1.234,5. How the game writes a ratio in the others is not known. */
const COMMA_GROUPS: ReadonlySet<Config["language"]> = new Set([
  "en",
  "ko",
  "ja",
  "cmn-Hant",
]);
const GROUPED = /^\d{1,3}([.,])\d{3}(?:\1\d{3})*(?:(?!\1)[.,]\d+)?$/;
const DECIMAL = /^\d+(?:[.,]\d+)?$/;

/**
 * Returns the number that a text such as `1,234.5` stands for, or null when it could be two. In a small window a comma
 * looks like a point, so `1.234` is one of these in every language.
 */
function readAmount(text: string, commaGroups: boolean): number | null {
  const separators = text.replace(/\d/g, "");
  const group = GROUPED.exec(text)?.[1];
  const isSure = commaGroups
    ? group === "," || !(group || separators.includes(","))
    : !group || separators.length > 1;
  if (!isSure || !(group || DECIMAL.test(text))) return null;
  const plain = group ? text.replaceAll(group, "") : text;
  const amount = Number(plain.replace(",", "."));
  return amount > 0 ? amount : null;
}

/** Returns the two sides of a ratio such as `1:3.75` in a language of the game, or null for a text that is not sure. */
export function parseRatio(
  text: string,
  language: Config["language"],
): Ratio | null {
  const sides = text.split(":");
  if (sides.length !== 2) return null;
  const [want, have] = sides.map((side) =>
    readAmount(side, COMMA_GROUPS.has(language)),
  );
  return want !== null && have !== null ? { want, have } : null;
}
