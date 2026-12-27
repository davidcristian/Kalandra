import type { Config } from "@/web/Config";

/**
 * Returns whether the app offers the sites that import the copied item text, Craft of Exile and FilterBlade, for the
 * language: English only, because no import of text in another language has been checked.
 */
export function offersItemImport(language: Config["language"]): boolean {
  return language === "en";
}
