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
  /** Whether the row names a gem, as in `Skill Level 20: Rain of Blades`. */
  gem: boolean;
}

/** An item name of the game data that a reward's text matches. */
export interface RewardName {
  namespace: RewardNamespace;
  name: string;
}

interface IndexEntry extends RewardName {
  level: number | undefined;
}

/** The names of the game data by their letters. */
export type RewardIndex = Map<string, IndexEntry[]>;

// Text recognition reads the thin digits of the game's font as these letters
const DIGIT_LOOKALIKES: Record<string, string> = {
  "I": "1",
  "l": "1",
  "|": "1",
  "i": "1",
  "O": "0",
  "o": "0",
};

// The edge of a rune can read as a short word before it
const QUANTITY = /^\s*(?:\S{1,3}\s+)?([\dIl|iOo]{1,3})\s*[xX×]\s*(?=\S)/;
// A number that reads as something else, such as `DIX` or `'x`, still ends in an x
const UNREAD_QUANTITY = /^\s*\S{1,3}[xX×]\s+(?=\S)/;
const BRACKETS = /[([{]([^()[\]{}]*)[)\]}]?\s*$/;
const GEM_LEVEL = /Level\s+(\S+)\s*$/i;
const MIN_NAME_LENGTH = 4;
const MIN_FUZZY_LENGTH = 6;
const MAX_LENGTH_DIFFERENCE = 3;
/** The smallest share of equal letters at which a name that is not equal still matches. */
const MIN_SIMILARITY = 0.84;

/** Returns the number that recognized digits stand for, or null. */
function readNumber(text: string): number | null {
  const digits = [...text].map((char) => DIGIT_LOOKALIKES[char] ?? char);
  const number = digits.join("");
  return /^[1-9]\d*$/.test(number) ? Number(number) : null;
}

function letters(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Splits a recognized line into its quantity, name and level. */
export function parseReward(line: string): RewardText {
  let rest = line;
  let quantity: number | null = null;
  const marker = QUANTITY.exec(rest) ?? UNREAD_QUANTITY.exec(rest);
  if (marker) {
    quantity = readNumber(marker[1] ?? "");
    rest = rest.slice(marker[0].length);
  }
  const colon = rest.indexOf(":");
  if (colon !== -1) {
    const level = GEM_LEVEL.exec(rest.slice(0, colon));
    return {
      quantity,
      name: rest.slice(colon + 1).trim(),
      level: level ? readNumber(level[1]) : undefined,
      gem: true,
    };
  }
  const brackets = BRACKETS.exec(rest);
  if (!brackets) {
    return { quantity, name: rest.trim(), level: undefined, gem: false };
  }
  return {
    quantity,
    name: rest.slice(0, brackets.index).trim(),
    level: readNumber(brackets[1].trim().split(/\s+/).at(-1) ?? ""),
    gem: false,
  };
}

/** Builds the index of the names that `namesOf` returns for each namespace. */
export function buildRewardIndex(
  namesOf: (namespace: RewardNamespace) => Iterable<string>,
): RewardIndex {
  const index: RewardIndex = new Map();
  for (const namespace of ["ITEM", "UNIQUE", "GEM"] as const) {
    for (const name of namesOf(namespace)) {
      const parsed = parseReward(name);
      const key = letters(parsed.name);
      const entry = { namespace, name, level: parsed.level ?? undefined };
      const entries = index.get(key);
      if (entries) entries.push(entry);
      else index.set(key, [entry]);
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
  for (const candidate of index.keys()) {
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
 * Returns the name of the game data that a reward's text matches, or null. A level must be equal: the price of one
 * level says nothing about the next.
 */
export function findRewardName(
  index: RewardIndex,
  reward: RewardText,
): RewardName | null {
  const key = letters(reward.name);
  if (key.length < MIN_NAME_LENGTH || reward.level === null) return null;
  const found = index.has(key) ? key : similarKey(index, key);
  if (found === null) return null;
  const entries = (index.get(found) ?? []).filter(
    (entry) => !reward.gem || entry.namespace === "GEM",
  );
  const leveled = entries.find(
    (entry) => entry.level !== undefined && entry.level === reward.level,
  );
  const match = leveled ?? entries.find((entry) => entry.level === undefined);
  return match ? { namespace: match.namespace, name: match.name } : null;
}
