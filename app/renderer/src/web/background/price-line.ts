/** Reads one line of a price file, which the price service builds from poe.ninja's answers. */

import { logToMain } from "./log-to-main";

let isReported = false;

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null; // The text was cut at the wrong place, which a line with "}}" in a value causes
  }
}

/** Where a line ends, since its last value, the sparkline, is an object. */
const LINE_END = "}}";

/**
 * Returns the line that starts at `start` in the text of a category, or null and one line in main's log for a text
 * that is no line with a price of 0 or more.
 */
export function readPriceLine<Line extends { primaryValue: number }>(
  lines: string,
  start: number,
): Line | null {
  const end = lines.indexOf(LINE_END, start) + LINE_END.length;
  const line = parsed(lines.slice(start, end));
  const price =
    typeof line === "object" && line !== null && "primaryValue" in line
      ? line.primaryValue
      : null;
  if (typeof price === "number" && Number.isFinite(price) && price >= 0) {
    return line as Line;
  }
  // Each lookup of the item fails the same way until the next file loads
  if (!isReported) {
    isReported = true;
    logToMain(
      "warn",
      "A line of the price file has no price, so its item has none",
    );
  }
  return null;
}
