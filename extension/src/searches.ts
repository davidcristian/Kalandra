/** Decides which listings the next search returns, since the trade site returns only 50 for one search. */

import {
  type Group,
  isCategory,
  isRarity,
  type Range,
  splitGroup,
} from "./groups.ts";
import { isCount, isRecord, list } from "./json.ts";

/** The newest 50 and the oldest 50 of a group are all of it up to this many. */
const BOTH_ENDS = 100;
/** The start of an ID tells the listings of one account apart. */
const ID_START = 12;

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
}

/** What is left to search, and what the searches before returned. The page keeps it as text. */
export interface Plan {
  steps: Step[];
  /** The listings that were found, as the starts of their IDs. */
  seen: string[];
  /** How many listings the account has, as the first search says. */
  total: number;
}

export interface Found {
  ids: readonly string[];
  /** How many listings the group has. */
  total: number;
  /** Whether the trade site counted them all. Otherwise the newest ones can be missing too. */
  isExact: boolean;
}

export const newPlan = (): Plan => ({
  steps: [{ group: {}, oldestFirst: false }],
  seen: [],
  total: 0,
});

export const idStart = (id: string) => id.slice(0, ID_START);

/** Returns the searches for the groups of a split, which have `left` listings together. */
function stepsFor([group, ...groups]: Group[], left: number | null): Step[] {
  if (!group || (left !== null && left <= 0)) return [];
  if (groups.length === 0 && left !== null && left > BOTH_ENDS) {
    // The size of the last group is known, so no search is needed to see that it is too large
    const parts = splitGroup(group, left);
    if (parts.length > 0) return stepsFor(parts, left);
  }
  return [{ group, oldestFirst: false, rest: { groups, left } }];
}

/** Returns the searches that a group and the rest of its split still need after `step` returned `found`. */
export function stepsAfter(step: Step, found: Found): Step[] {
  const { group, oldestFirst, newest = [], rest } = step;
  const { total, isExact } = found;
  const left = rest?.left == null || !isExact ? null : rest.left - total;
  const others = rest ? stepsFor(rest.groups, left) : [];
  const starts = found.ids.map(idStart);
  if (starts.length === 0) return others;
  // Listings of the same second have no fixed order, so both ends can return the same ones
  const isWhole = new Set([...newest, ...starts]).size >= total;
  if (isWhole && isExact) return others;
  const parts = splitGroup(group, total);
  if (!oldestFirst && (parts.length === 0 || (isExact && total <= BOTH_ENDS))) {
    return [{ group, oldestFirst: true, newest: starts }, ...others];
  }
  return [...stepsFor(parts, isExact ? total : null), ...others];
}

/** Returns the plan as text for the page, or null when nothing is left to search. */
export function writePlan(plan: Plan): string | null {
  return plan.steps.length === 0 ? null : JSON.stringify(plan);
}

function readRange(value: unknown): Range | null | undefined {
  if (value === undefined) return undefined;
  const [low, high, ...rest] = list(value);
  const isRange = isCount(low) && isCount(high) && low <= high && !rest.length;
  return isRange ? [low, high] : null;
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
  const levels = readRange(value.levels);
  const stacks = readRange(value.stacks);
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
  const groups = readAll(value.groups, readGroup);
  const left = value.left === null || isCount(value.left) ? value.left : -1;
  return groups === null || left === -1 ? null : { groups, left };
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
  if (!isRecord(value) || !isCount(value.total)) return null;
  const steps = readAll(value.steps, readStep);
  if (steps === null || steps.length === 0) return null;
  return { steps, seen: list(value.seen).map(String), total: value.total };
}
