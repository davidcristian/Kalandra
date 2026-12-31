// Adapted from MIT licensed code by Endre Sølvberg Tønnessen, under the notice in LICENSES/MIT.txt.

/** The namespaces of the item data that a reward can be in. */
export type RewardNamespace = "ITEM" | "UNIQUE" | "GEM";

/** A reward as the panel writes it, such as `3x Divine Orb`. */
export interface RewardText {
  /** The number before the `x`, or null when the row has none or it cannot be read. */
  quantity: number | null;
  name: string;
  /** The number in `(Level 19)` or `Skill Level 20:`; null when it cannot be read, undefined when there is none. */
  level: number | null | undefined;
  /** Whether the row has a colon, as a gem has in `Skill Level 20: Rain of Blades`. */
  gem: boolean;
  /** The same row read as an item with a colon in its name, such as `Zarokh's Reliquary Key: Temporalis`. */
  item?: RewardText;
}

/** An item name of the game data that a reward's text matches. */
export interface RewardName {
  namespace: RewardNamespace;
  name: string;
}

interface IndexEntry extends RewardName {
  level: number | undefined;
}

/** The names of the game data by their letters, those of them with a colon, and every longer word in them. */
export interface RewardIndex {
  names: Map<string, IndexEntry[]>;
  withColon: Map<string, IndexEntry[]>;
  words: Set<string>;
}

// Text recognition reads the thin digits of the game's font as these letters
const DIGIT_LOOKALIKES: Record<string, string> = {
  "I": "1",
  "l": "1",
  "|": "1",
  "i": "1",
  "O": "0",
  "o": "0",
  // Cyrillic letters
  "З": "3",
  "О": "0",
  "о": "0",
};
const DIGIT = String.raw`[\dIl|iOoЗОо]`;
const ZERO = "[0OoОо]";

// The game writes a thousand as 1,000, 1.000, 1 000 or 1000, by its language. Recognition can take one mark for the
// other, leave it out, or put a space after it
const QUANTITY = String.raw`${DIGIT}{1,3}(?:[.,]?\s?${DIGIT}{3})*`;
// At the start of a row, the edge of a rune can read as a digit too. Without a mark, only three digits that start with 0,
// as no quantity does, are sure to continue the digits before them
const FIRST_QUANTITY = String.raw`${DIGIT}{1,3}(?:(?:[.,]\s?|\s?(?=${ZERO}))${DIGIT}{3})*`;
/** A word that can be the first digits of a quantity, before its mark or its last three digits. */
const FIRST_DIGITS = String.raw`\S*${DIGIT}(?:[.,]|\s+${DIGIT}{3}(?!${DIGIT}))`;
/** A word that is the whole quantity, since the name after it starts as one does: `3x Ox Idol`, `3x Ixchel's Torment`. */
const BEFORE_NAME = String.raw`\S*[xX×]\s+(?:${ZERO}[xX×]\s|[1Il|][xX×][a-z])`;
/** The edge of a rune, which can read as a short word. */
const RUNE_EDGE = String.raw`(?!${FIRST_DIGITS}|${BEFORE_NAME})\S{1,3}\s+`;

/** Where a row has its quantity: `unread` finds one that is no sure number, such as `DIX`, `'x` or `1.5x`. */
interface QuantityPlace {
  read: RegExp;
  unread?: RegExp;
}

// The game's `EXPEDITION_REWARD` text without the quantity {0} and the name {1}, by whether the quantity is first
const QUANTITY_FIRST: Partial<Record<string, QuantityPlace>> = {
  "x": {
    read: new RegExp(
      `^(?:${RUNE_EDGE})?(${FIRST_QUANTITY})\\s*[xX×]\\s*(?=\\S)`,
    ),
    unread: /^(?:\S{1,3}|(?:\S{1,3}\s+)?\S*\d\S*\s*)[xX×]\s+(?=\S)/,
  },
  "": {
    // A name starts with no digit, so digits after the quantity belong to it
    read: new RegExp(`^(${FIRST_QUANTITY})\\s+(?=[^\\s\\d])(?!${DIGIT}{3}\\s)`),
    unread: new RegExp(`^\\S*\\d\\S*(?:\\s+${DIGIT}{3})?\\s+(?=\\S)`),
  },
};
const QUANTITY_LAST: Partial<Record<string, QuantityPlace>> = {
  "x": {
    read: new RegExp(`\\s[xX×]\\s*(${QUANTITY})$`),
    unread: /\s(?:[x×]\S{1,2}|[xX×]\s*\S*\d[\d\s.,]*)$/,
  },
  "()": {
    read: new RegExp(`\\(\\s*(${QUANTITY})\\s*\\)$`),
    unread: /\((?:\S{1,3}|[\d\s.,]+)\)$/,
  },
};
// Recognition can put a space between two digits, and the last one alone would be another level
const SPLIT_NUMBER = new RegExp(
  `(?<=^| )(${DIGIT}+) (?=${DIGIT}+(?: |$))`,
  "g",
);
const BRACKETS = /[([{]([^()[\]{}]*)[)\]}]?$/;
const EAST_ASIAN =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u30fc]/gu;
const MIN_NAME_LENGTH = 4;
/** The same for a name in Chinese, Japanese or Korean, such as the three signs of the Divine Orb. */
const MIN_EAST_ASIAN_LENGTH = 2;
const MIN_FUZZY_LENGTH = 6;
const MAX_LENGTH_DIFFERENCE = 3;
const MIN_WORD_LENGTH = 4;
/** The smallest share of equal letters at which a name that is not equal still matches. */
const MIN_SIMILARITY = 0.84;

/** Returns the number that recognized digits stand for, or null. */
function readNumber(text: string): number | null {
  const digits = [...text].map((char) => DIGIT_LOOKALIKES[char] ?? char);
  const number = digits.join("");
  return /^[1-9]\d*$/.test(number) ? Number(number) : null;
}

function letters(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * Returns the level in a text such as `Level 19` or `レベル19`: null when it cannot be read, and undefined when the
 * text is words alone.
 */
function readLevel(text: string): number | null | undefined {
  // Chinese, Japanese and Korean have no space between the word and the number
  const words = text
    .replace(EAST_ASIAN, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(SPLIT_NUMBER, "$1")
    .split(" ")
    .filter(Boolean);
  const last = words.at(-1);
  if (last === undefined) return undefined;
  const number = words.find((word) => /\d/.test(word)) ?? last;
  // A word of three letters or more is no number that was read wrong
  return readNumber(number) ?? (/\p{L}{3}/u.test(number) ? undefined : null);
}

/** Splits a name such as `Thaumaturgic Flux (Level 19)`. Brackets with words alone are part of the name. */
function splitLevel(text: string): Pick<RewardText, "name" | "level"> {
  const brackets = BRACKETS.exec(text);
  const level = brackets ? readLevel(brackets[1]) : undefined;
  return brackets && level !== undefined
    ? { name: text.slice(0, brackets.index).trim(), level }
    : { name: text, level: undefined };
}

/** Cuts the quantity from a line, where `format`, the game's `EXPEDITION_REWARD` text, has it. */
function cutQuantity(
  line: string,
  format: string,
): { quantity: number | null; rest: string } {
  const marker = format.replace("{0}", "").replace("{1}", "").trim();
  const places = format.startsWith("{0}") ? QUANTITY_FIRST : QUANTITY_LAST;
  const place = places[marker];
  const read = place?.read.exec(line);
  const found = read ?? place?.unread?.exec(line);
  if (!found) return { quantity: null, rest: line };
  return {
    quantity: read ? readNumber(read[1].replace(/[.,\s]/g, "")) : null,
    rest: line.replace(found[0], "").trim(),
  };
}

/** Splits a recognized line into its quantity, name and level, by the game's `EXPEDITION_REWARD` text. */
export function parseReward(line: string, format: string): RewardText {
  const { quantity, rest } = cutQuantity(
    line.normalize("NFKC").trim(),
    format.trim(),
  );
  const item = { quantity, ...splitLevel(rest), gem: false };
  const colon = rest.indexOf(":");
  if (colon === -1) return item;
  return {
    quantity,
    name: rest.slice(colon + 1).trim(),
    level: readLevel(rest.slice(0, colon)),
    gem: true,
    item,
  };
}

function longWords(name: string): string[] {
  return name
    .split(/\s+/)
    .map(letters)
    .filter((word) => word.length >= MIN_WORD_LENGTH);
}

/** Builds the index of the names that `namesOf` returns for each namespace. */
export function buildRewardIndex(
  namesOf: (namespace: RewardNamespace) => Iterable<string>,
): RewardIndex {
  const index: RewardIndex = {
    names: new Map(),
    withColon: new Map(),
    words: new Set(),
  };
  for (const namespace of ["ITEM", "UNIQUE", "GEM"] as const) {
    for (const name of namesOf(namespace)) {
      const parsed = splitLevel(name.normalize("NFKC"));
      const key = letters(parsed.name);
      const entry = { namespace, name, level: parsed.level ?? undefined };
      for (const word of longWords(parsed.name)) index.words.add(word);
      const entries = index.names.get(key);
      if (entries) entries.push(entry);
      else index.names.set(key, [entry]);
      if (parsed.name.includes(":")) index.withColon.set(key, [entry]);
    }
  }
  return index;
}

/** Returns the number of letters to add, remove or change to turn `a` into `b`. */
export function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current.push(
        Math.min(
          previous[j] + 1,
          current[j - 1] + 1,
          previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/** Returns the key most similar to `key`, or null when none is similar enough or two are equally similar. */
function similarKey(index: RewardIndex, key: string): string | null {
  if (key.length < MIN_FUZZY_LENGTH) return null;
  let best: string | null = null;
  let bestSimilarity = MIN_SIMILARITY;
  let tied = false;
  for (const candidate of index.names.keys()) {
    if (Math.abs(candidate.length - key.length) > MAX_LENGTH_DIFFERENCE) {
      continue;
    }
    const similarity =
      1 - editDistance(key, candidate) / Math.max(key.length, candidate.length);
    if (similarity > bestSimilarity) {
      best = candidate;
      bestSimilarity = similarity;
      tied = false;
    } else if (similarity === bestSimilarity && best !== null) {
      tied = true;
    }
  }
  return tied ? null : best;
}

/**
 * Returns whether `name` has a word of the game that `key` lacks. Such a word was read right, so the two are different
 * names, such as a lesser and a greater rune whose words differ by two letters in French.
 */
function hasOtherWord(index: RewardIndex, name: string, key: string): boolean {
  return longWords(name).some(
    (word) => index.words.has(word) && !key.includes(word),
  );
}

/**
 * Returns the name of the game data that a reward's text matches, or null. A row with a colon is a gem only when no
 * name with a colon matches it. A level must be equal: the price of one level says nothing about the next.
 */
export function findRewardName(
  index: RewardIndex,
  reward: RewardText,
): RewardName | null {
  const item =
    reward.item &&
    findRewardName({ ...index, names: index.withColon }, reward.item);
  if (item) return item;
  const key = letters(reward.name);
  const minLength =
    key.search(EAST_ASIAN) === -1 ? MIN_NAME_LENGTH : MIN_EAST_ASIAN_LENGTH;
  if (key.length < minLength || reward.level === null) return null;
  const found = index.names.has(key) ? key : similarKey(index, key);
  if (found === null) return null;
  if (found !== key && hasOtherWord(index, reward.name, found)) return null;
  const entries = (index.names.get(found) ?? []).filter(
    (entry) => !reward.gem || entry.namespace === "GEM",
  );
  const leveled = entries.find(
    (entry) => entry.level !== undefined && entry.level === reward.level,
  );
  const match = leveled ?? entries.find((entry) => entry.level === undefined);
  return match ? { namespace: match.namespace, name: match.name } : null;
}
