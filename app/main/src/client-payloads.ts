/** The forms of the payloads that a page sends to main, for the readers in client-events.ts. */

import type { AccountAction } from "../../ipc/account";
import type { PriceSample, SampleOrigin } from "../../ipc/price-sample";
import type { RendererLogLevel } from "../../ipc/renderer-log";
import type { ReadingButton, ShownReading } from "../../ipc/screen-reading";
import type { ClientLogEvent } from "../../ipc/types";
import { isArea, isNumber, isRecord, isText, isWhole } from "./payload-checks";

export const LONGEST_NAME = 200;
/** A line of a CSV file, or a log line of the page before main cuts it. */
export const LONGEST_LINE = 100_000;
export const LONGEST_CONFIG = 32 * 1024 * 1024;
/** A PNG image of the reward names of one panel, in base64. */
export const LONGEST_IMAGE = 32 * 1024 * 1024;
/** The website takes no longer price check. */
const LONGEST_SAMPLE = 512 * 1024;
const MOST_LISTINGS = 100;
/** A quad tab has 576 places, and each item in it can have a button. */
const MOST_BUTTONS = 5000;
export const MOST_PRESSED = 32;
export const LAST_BUTTON = 63;

// Each list names every value of its type, so a new value fails the type check here until it is added
export const ACCOUNT_ACTIONS: Record<AccountAction, true> = {
  "sign-in": true,
  "cancel": true,
  "sign-out": true,
  "open-website": true,
  "refresh": true,
};
export const LOG_LEVELS: Record<RendererLogLevel, true> = {
  error: true,
  warn: true,
  info: true,
};
const SAMPLE_ORIGINS: Record<SampleOrigin, true> = {
  "price-check": true,
  "stash": true,
  "expedition": true,
};
const LOG_EVENTS: Record<ClientLogEvent["type"], true> = {
  "log": true,
  "game-start": true,
  "load-zone": true,
  "level-up": true,
  "game-version": true,
  "alt-tab": true,
  "npc": true,
  "player-death": true,
  "passive-tree": true,
  "permanent-bonus": true,
  "skill-point": true,
  "map-nav": true,
  "afk": true,
};

export function isOneOf<Name extends string>(
  names: Record<Name, true>,
  value: unknown,
): value is Name {
  return typeof value === "string" && Object.hasOwn(names, value);
}

function isNames(value: unknown, most: number): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= most &&
    value.every((name) => isText(name, LONGEST_NAME))
  );
}

/** Returns whether a value has the fields of a price check that main can check. The website checks the rest. */
export function isPriceSample(value: unknown): value is PriceSample {
  if (!isRecord(value) || value.version !== 1) return false;
  const { id, check, app, site, language, realm, league, item } = value;
  const names = [id, check, app, site, language, realm, league];
  return (
    names.every((name) => isText(name, LONGEST_NAME)) &&
    isOneOf(SAMPLE_ORIGINS, value.source) &&
    isWhole(value.search, 1, Number.MAX_SAFE_INTEGER) &&
    isNumber(value.age, 0) &&
    isWhole(value.total, 0, Number.MAX_SAFE_INTEGER) &&
    typeof value.inexact === "boolean" &&
    isRecord(item) &&
    isText(item.name, LONGEST_NAME) &&
    isText(item.kind, LONGEST_NAME) &&
    Array.isArray(item.modifiers) &&
    isNames(value.found, MOST_LISTINGS) &&
    Array.isArray(value.listings) &&
    value.listings.length <= MOST_LISTINGS &&
    isNames(value.unknown, MOST_LISTINGS) &&
    JSON.stringify(value).length <= LONGEST_SAMPLE
  );
}

export function isLogEvent(value: unknown): value is ClientLogEvent {
  return (
    isRecord(value) &&
    isNumber(value.ts) &&
    isNumber(value.ms) &&
    isOneOf(LOG_EVENTS, value.type)
  );
}

function isReadingButton(value: unknown): value is ReadingButton {
  return isArea(value) && "id" in value && isText(value.id, LONGEST_NAME);
}

export function isShownReading(value: unknown): value is ShownReading {
  return (
    isRecord(value) &&
    Array.isArray(value.buttons) &&
    value.buttons.length <= MOST_BUTTONS &&
    value.buttons.every(isReadingButton) &&
    typeof value.closeOnClick === "boolean" &&
    isOneOf({ any: true, ctrl: true, never: true }, value.closeOnWheel)
  );
}
