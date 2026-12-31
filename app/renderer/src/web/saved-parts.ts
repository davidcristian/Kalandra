/** Gives a part of a saved config its default where the file has none or one of another form, such as a text in place of a list. */

import { logToMain } from "./background/log-to-main";

export type Saved = Record<string, unknown>;

/** Writes each part that a repair changes to main's log, and keeps whether there was one. */
export class RepairLog {
  isRepaired = false;

  replaced(part: string, by = "its default"): void {
    this.write(`no usable ${part}, so Kalandra uses ${by}`);
  }

  leftOut(part: string): void {
    this.write(
      `a value in ${part} that is not usable, so Kalandra leaves it out`,
    );
  }

  private write(problem: string): void {
    this.isRepaired = true;
    logToMain("warn", `The saved settings have ${problem}`);
  }
}

/** The version whose step adds each of these parts, so an older config gets it there. */
const ADDED_BY_STEP = new Map([
  ["savedAugments", 35],
  ["language", 38],
  ["gridCorrection", 46],
  ["trashThreshold", 47],
  ["screenReading", 51],
  ["controller", 54],
]);

/**
 * The part inside each of these parts that the start of the page reads. Any other one that is missing can be the
 * user's choice, such as a hotkey without buttons.
 */
const INNER_PART = new Map([
  ["controller", "bindings"],
  ["maps", "selectedStats"],
  ["profiles", "chaos"],
  ["chaos", "modOpts"],
]);

export function isObject(value: unknown): value is Saved {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formOf(value: unknown): string {
  if (Array.isArray(value)) return "list";
  return value === null ? "null" : typeof value;
}

const isText = (value: unknown) => typeof value === "string";

/** What an entry of these lists is. An entry of any other list is an object. */
const IS_ENTRY = new Map<string, (entry: unknown) => boolean>([
  ["wmFlags", isText],
  ["images", (entry) => isObject(entry) && isText(entry.url)],
]);

/** Removes each value of `saved` under these keys that is no list, such as the controller buttons of a hotkey. */
export function removeNonLists(
  saved: Saved,
  log: RepairLog,
  keys = Object.keys(saved),
): void {
  for (const key of keys) {
    if (saved[key] === undefined || Array.isArray(saved[key])) continue;
    Reflect.deleteProperty(saved, key);
    log.leftOut(key);
  }
}

function readableList(key: string, list: unknown[], log: RepairLog): unknown[] {
  const entries = list.filter(IS_ENTRY.get(key) ?? isObject);
  if (entries.length < list.length) log.leftOut(key);
  for (const entry of entries) {
    if (isObject(entry)) removeNonLists(entry, log, ["buttons"]);
  }
  return entries;
}

/** Gives `saved` a copy of each of `defaults` that it lacks or has in another form, and leaves out what is no entry of a list. */
export function fillParts(
  saved: Saved,
  defaults: Saved,
  configVersion: number,
  log: RepairLog,
): void {
  for (const [key, part] of Object.entries(defaults)) {
    if (formOf(saved[key]) !== formOf(part)) {
      const isAddedLater = configVersion < (ADDED_BY_STEP.get(key) ?? 0);
      if (!isAddedLater || saved[key] !== undefined) log.replaced(key);
      if (isAddedLater) {
        Reflect.deleteProperty(saved, key);
        continue;
      }
      saved[key] = structuredClone(part);
    }
    const value = saved[key];
    if (Array.isArray(value)) saved[key] = readableList(key, value, log);
    const inner = INNER_PART.get(key);
    if (inner && isObject(value) && isObject(part) && inner in part) {
      fillParts(value, { [inner]: part[inner] }, configVersion, log);
    }
  }
}
