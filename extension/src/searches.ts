/** Decides which listings the next search returns, since the trade site returns only 50 for one search. */

import {
  type Group,
  isCategory,
  isRarity,
  MAX_ITEM_LEVEL,
  MAX_STACK,
  type Range,
  splitGroup,
} from "./groups.ts";
import { isCount, isRecord, list } from "./json.ts";

/** The newest 50 and the oldest 50 of a group are all of it up to this many. */
const BOTH_ENDS = 100;
/** More listings than an account has: they fill over 1,700 quad tabs of 576 places. */
const MOST_LISTINGS = 1_000_000;
/** The start of an ID tells the listings of one account apart. */
const ID_START = 12;

/** Returns whether a value can be the number of an account's listings, or of a part of them. */
export const isListingCount = (value: unknown): value is number =>
  isCount(value) && value <= MOST_LISTINGS;

/** The groups of a split that come after the first one. */
interface Rest {
  groups: Group[];
  /** How many listings the first one and these have together, or null when the trade site did not count them. */
  left: number | null;
}

/** One search: a group from its newest listings on, or from its oldest. */
export interface Step {
  group: Group;
  oldestFirst: boolean;
  /** What the search from the other end returned, as the starts of the IDs. */
  newest?: string[];
  rest?: Rest;
  /** Whether the trade site counted a group that contains this one, or this one itself. */
  isCounted?: boolean;
}

/** What is left to search, and what the searches before returned. The page keeps it as text. */
export interface Plan {
  steps: Step[];
  /** The listings that were found, as the starts of their IDs. */
  seen: string[];
  /** How many listings the groups have that the trade site counted. */
  counted: number;
  /** How many groups it did not count yet. With 0, `counted` is the number of all listings. */
  uncounted: number;
}

export interface Found {
  ids: readonly string[];
  /** How many listings the group has. */
  total: number;
  /** Whether the trade site counted them all. Otherwise there are more, and the newest ones can be missing too. */
  isExact: boolean;
}

export const newPlan = (): Plan => ({
  steps: [{ group: {}, oldestFirst: false }],
  seen: [],
  counted: 0,
  uncounted: 1,
});

export const idStart = (id: string) => id.slice(0, ID_START);

/** Returns the searches for the groups of a split, which have `left` listings together. */
function stepsFor(
  [group, ...groups]: Group[],
  left: number | null,
  isCounted: boolean,
): Step[] {
  if (!group || (left !== null && left <= 0)) return [];
  if (groups.length === 0 && left !== null && left > BOTH_ENDS) {
    // The size of the last group is known, so no search is needed to see that it is too large
    const parts = splitGroup(group, left);
    if (parts.length > 0) return stepsFor(parts, left, isCounted);
  }
  return [{ group, oldestFirst: false, rest: { groups, left }, isCounted }];
}

/** Returns what a group still needs after a search: its other end, or its parts. No parts mean that it needs nothing. */
function needOf(
  { group, oldestFirst, newest = [] }: Step,
  { ids, total, isExact }: Found,
): "other end" | Group[] {
  // Listings of the same second have no fixed order, so both ends can return the same ones
  const isWhole = new Set([...newest, ...ids.map(idStart)]).size >= total;
  if (ids.length === 0 || (isWhole && isExact)) return [];
  const parts = splitGroup(group, total);
  const areEndsAll = parts.length === 0 || (isExact && total <= BOTH_ENDS);
  return areEndsAll && !oldestFirst ? "other end" : parts;
}

/**
 * Returns the plan after its first search returned `found`, and the IDs that no search returned before. The groups of a
 * split come before their parts, so that all of them are counted soon.
 */
export function planAfter(
  { steps: [step, ...later], seen, counted, uncounted }: Plan,
  found: Found,
): { plan: Plan; ids: string[] } {
  const { group, rest, oldestFirst } = step;
  const { total, isExact } = found;
  const known = new Set(seen);
  const ids = found.ids.filter((id) => !known.has(idStart(id)));
  const plan = { seen: [...seen, ...ids.map(idStart)], counted, uncounted };

  const need = needOf(step, found);
  const parts = need === "other end" ? [] : need;
  if (!step.isCounted && !oldestFirst) {
    const isDone = isExact || found.ids.length === 0;
    if (isDone) plan.counted += total;
    plan.uncounted += (isDone ? 0 : Math.max(parts.length, 1)) - 1;
  }
  if (plan.uncounted === 0 && plan.seen.length >= plan.counted) {
    return { plan: { ...plan, steps: [] }, ids };
  }

  const isCounted = step.isCounted === true || isExact;
  const left = rest?.left == null || !isExact ? null : rest.left - total;
  const others = stepsFor(rest?.groups ?? [], left, step.isCounted === true);
  const newest = found.ids.map(idStart);
  const own =
    need === "other end"
      ? [{ group, oldestFirst: true, newest, isCounted }]
      : stepsFor(parts, isExact ? total : null, isCounted);
  return { plan: { ...plan, steps: [...others, ...own, ...later] }, ids };
}

/** Returns the plan as text for the page, or null when nothing is left to search. */
export function writePlan(plan: Plan): string | null {
  return plan.steps.length === 0 ? null : JSON.stringify(plan);
}

/** Returns a range of values from 1 to `highest`, or null when it is not one. */
function readRange(value: unknown, highest: number): Range | null | undefined {
  if (value === undefined) return undefined;
  const [low, high, ...rest] = list(value);
  if (!isCount(low) || !isCount(high) || rest.length > 0) return null;
  return low >= 1 && low <= high && high <= highest ? [low, high] : null;
}

function readName(
  value: unknown,
  isKnown: (name: string) => boolean,
): string | null | undefined {
  if (value === undefined) return undefined;
  return typeof value === "string" && isKnown(value) ? value : null;
}

function readGroup(value: unknown): Group | null {
  if (!isRecord(value)) return null;
  const levels = readRange(value.levels, MAX_ITEM_LEVEL);
  const stacks = readRange(value.stacks, MAX_STACK);
  const category = readName(value.category, isCategory);
  const rarity = readName(value.rarity, isRarity);
  if (levels === null || stacks === null) return null;
  if (category === null || rarity === null) return null;
  return { levels, stacks, category, rarity };
}

/** Returns every value that `read` returns, or null when one of them is null. */
function readAll<T>(
  values: unknown,
  read: (value: unknown) => T | null,
): T[] | null {
  const all = list(values).map(read);
  const known = all.filter((value) => value !== null);
  return known.length === all.length ? known : null;
}

function readRest(value: unknown): Rest | null | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) return null;
  const { left } = value;
  const groups = readAll(value.groups, readGroup);
  const isLeft = left === null || isListingCount(left);
  return groups !== null && isLeft ? { groups, left } : null;
}

function readStep(value: unknown): Step | null {
  if (!isRecord(value)) return null;
  const [group, rest] = [readGroup(value.group), readRest(value.rest)];
  if (group === null || rest === null) return null;
  return {
    group,
    oldestFirst: value.oldestFirst === true,
    newest: list(value.newest).map(String),
    rest,
    isCounted: value.isCounted === true,
  };
}

/** Returns the plan of a text from the page, or null when it is not one that `writePlan()` wrote. */
export function readPlan(text: string): Plan | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    console.warn("The page sent a plan that is not JSON:", error);
    return null;
  }
  if (!isRecord(value)) return null;
  const { counted, uncounted } = value;
  const steps = readAll(value.steps, readStep);
  if (steps === null || steps.length === 0) return null;
  if (!isListingCount(counted) || !isListingCount(uncounted)) return null;
  return { steps, seen: list(value.seen).map(String), counted, uncounted };
}
