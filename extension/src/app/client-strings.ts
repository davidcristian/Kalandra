/** Stands in for the app's loader of the game's texts, because a service worker cannot import a file later. */

import type { TranslationDict } from "@/assets/data/interfaces";
import english from "../../../app/renderer/public/data/en/client_strings.js";

export async function loadClientStrings(): Promise<TranslationDict> {
  return english;
}
