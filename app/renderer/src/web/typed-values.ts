/** Turns the values that a user types into the settings into those that the page, main and the trade site use. */

import { computed, type WritableComputedRef } from "vue";
import type { Config } from "./Config";
import type { LibraryWidget } from "./library/widget";
import { validFontSize } from "./settings/font-size";
import { findWidget } from "./settings/utils";

const trimmed = (text: string): string => text.trim();

/** Returns a path without the spaces around it and without the quotes that Windows puts around a copied one. */
export function plainPath(path: string): string {
  const quoted = /^"(.*)"$/.exec(path.trim());
  return (quoted ? quoted[1] : path).trim();
}

// A file that someone edited can hold a value of any type, or none
function changeText<KeyT extends string>(
  values: Partial<Record<KeyT, unknown>>,
  key: KeyT,
  change: (text: string) => string,
): void {
  const value = values[key];
  if (typeof value === "string") values[key] = change(value);
}

/** Returns a copy of a config with the league, the account name, the paths and the font size as the page uses them. */
export function withUsableValues(config: Config): Config {
  const copy: Config = JSON.parse(JSON.stringify(config));
  copy.fontSize = validFontSize(copy.fontSize);
  changeText(copy, "leagueId", trimmed);
  changeText(copy, "accountName", trimmed);
  changeText(copy, "clientLog", plainPath);
  const library = findWidget<LibraryWidget>("library", copy);
  if (library) changeText(library, "libraryOutputPath", plainPath);
  return copy;
}

/** Returns the model of a field for a path, which stores it as `plainPath()` returns it. */
export function pathModel<KeyT extends string>(
  getObj: () => Record<KeyT, string | null>,
  key: KeyT,
): WritableComputedRef<string | null, string> {
  return computed({
    get: () => getObj()[key],
    set: (path: string) => {
      getObj()[key] = plainPath(path);
    },
  });
}

/**
 * Returns what a number field calls on its `change` event, when the user leaves it or presses Enter. It stores the typed
 * number within the limits, keeps the stored one for a text that is no number, and shows what is stored.
 */
export function numberSetter<KeyT extends string>(
  getObj: () => Record<KeyT, number>,
  key: KeyT,
  { min, max }: { min: number; max: number },
) {
  return (event: Event): void => {
    const field = event.target as HTMLInputElement;
    const typed = Number.parseFloat(field.value);
    if (Number.isFinite(typed)) {
      getObj()[key] = Math.min(Math.max(typed, min), max);
    }
    field.value = String(getObj()[key]);
  };
}
