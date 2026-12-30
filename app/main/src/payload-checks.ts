/** Checks of values that a page or another program sent, which can have any form. */

export type Fields = Record<string, unknown>;

/** Screens are far smaller, and a number above it is no place on one. */
const MOST_PIXELS = 1_000_000;

export function isRecord(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isText(value: unknown, longest: number): value is string {
  return typeof value === "string" && value.length <= longest;
}

/** Returns whether a value is a number from `min` to `max`. NaN and the infinities, which JSON gives for `1e999`, are none. */
export function isNumber(
  value: unknown,
  min = -Number.MAX_VALUE,
  max = Number.MAX_VALUE,
): value is number {
  return typeof value === "number" && value >= min && value <= max;
}

export function isWhole(
  value: unknown,
  min: number,
  max: number,
): value is number {
  return isNumber(value, min, max) && Number.isInteger(value);
}

/** Returns whether a value is a place on a screen. */
export function isPoint(value: unknown): value is { x: number; y: number } {
  return (
    isRecord(value) &&
    isNumber(value.x, -MOST_PIXELS, MOST_PIXELS) &&
    isNumber(value.y, -MOST_PIXELS, MOST_PIXELS)
  );
}

/** Returns whether a value is an area of a screen. */
export function isArea(
  value: unknown,
): value is { x: number; y: number; width: number; height: number } {
  return (
    isPoint(value) &&
    "width" in value &&
    isNumber(value.width, 0, MOST_PIXELS) &&
    "height" in value &&
    isNumber(value.height, 0, MOST_PIXELS)
  );
}

/** Returns why a text is no config, or null for one: a JSON object with a number as its version and a list of widgets. */
export function configFault(text: string): string | null {
  let config: unknown;
  try {
    config = JSON.parse(text);
  } catch {
    return "it is not JSON";
  }
  if (!isRecord(config)) return "it is no JSON object";
  if (!isNumber(config.configVersion)) return "its configVersion is no number";
  return Array.isArray(config.widgets) ? null : "its widgets are no list";
}

/** Returns a text of another program as one short line for the log, where its line breaks would start lines of their own. */
export function logText(text: string, longest = 200): string {
  const line = text.slice(0, longest + 1).replace(/\p{Cc}/gu, " ");
  return line.length > longest ? `${line.slice(0, longest)}...` : line;
}
