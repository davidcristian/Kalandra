export const DEFAULT_INTERVAL_MINUTES = 10;
export const MIN_INTERVAL_MINUTES = 5;
export const MAX_INTERVAL_MINUTES = 24 * 60;
export const DEFAULT_SEARCH_PACE = 40;
// The trade site allows a signed-in account 60 searches in 5 minutes, and 30 without a sign-in (December 2026)
export const MAX_SEARCH_PACE = 60;
export const DEFAULT_SEARCH_BUDGET = 400;
// The trade site allows 600 searches per IP in 6 hours (x-rate-limit-ip of a search on 2026-12-22)
export const MAX_SEARCH_BUDGET = 600;
export const SEARCH_WINDOW_HOURS = 6;
/** The slots of a regular tab and of a quad one. */
export const TAB_SLOTS = 144;
export const QUAD_TAB_SLOTS = 576;

/** The settings of the stash prices widget that the reader reads. */
export interface ReaderSettings {
  enabled: boolean;
  tabName: string;
  intervalMinutes: number;
  /** The most trade searches in 5 minutes, with those of the user. */
  searchPace: number;
  searchBudget: number;
  /** The most items of the tab to read and price, or 0 for no limit. */
  maxItems: number;
}

/** Returns the interval in minutes: 5 to a day, and the default for a value that is not a number. */
export function clampInterval(minutes: number): number {
  if (!Number.isFinite(minutes)) return DEFAULT_INTERVAL_MINUTES;
  return Math.min(
    MAX_INTERVAL_MINUTES,
    Math.max(MIN_INTERVAL_MINUTES, Math.round(minutes)),
  );
}

/** Returns the most searches in 5 minutes: 1 to 60, and the default for a value that is not a number. */
export function clampPace(searches: number): number {
  if (!Number.isFinite(searches)) return DEFAULT_SEARCH_PACE;
  return Math.min(MAX_SEARCH_PACE, Math.max(1, Math.round(searches)));
}

/** Returns the search budget: 0 to 600, and the default for a value that is not a number. */
export function clampBudget(searches: number): number {
  if (!Number.isFinite(searches)) return DEFAULT_SEARCH_BUDGET;
  return Math.min(MAX_SEARCH_BUDGET, Math.max(0, Math.round(searches)));
}

/** Returns the most items to price: 0 or more, and a regular tab's slots for a value that is negative or not a number. */
export function clampMaxItems(items: number): number {
  return Number.isFinite(items) && items >= 0 ? Math.round(items) : TAB_SLOTS;
}

/** Returns the most items to price as a count, which is infinite for the setting 0. */
export function itemLimit({ maxItems }: ReaderSettings): number {
  return clampMaxItems(maxItems) || Infinity;
}
