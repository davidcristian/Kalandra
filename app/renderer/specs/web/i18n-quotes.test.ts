import { describe, expect, it } from "vitest";
import { readMessages } from "./app-i18n";

/** Returns the texts that a text quotes, in the order they stand in. */
function quotes(text: string): string[] {
  return [...text.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

describe("the quotes in the German tips", () => {
  const english = readMessages("en");
  const german = readMessages("de");

  it("name the labels of the German file", () => {
    // A text of the English file can be the label of more than one key, so every German text of it counts
    const labels = new Map<string, string[]>();
    for (const [key, text] of english) {
      const texts = labels.get(text.toLowerCase()) ?? [];
      texts.push(german.get(key) ?? "");
      labels.set(text.toLowerCase(), texts);
    }

    const wrong: string[] = [];
    for (const [key, text] of german) {
      if (!key.startsWith("tips.")) continue;
      const englishText = english.get(key);
      if (englishText === undefined) continue;
      const englishQuotes = quotes(englishText);
      const germanQuotes = quotes(text);
      englishQuotes.forEach((englishQuote, i) => {
        const texts = labels.get(englishQuote.toLowerCase());
        // A quote that no label of the English file has names something of the game
        if (texts === undefined) return;
        if (!texts.includes(germanQuotes[i])) {
          wrong.push(`${key}: "${germanQuotes[i]}" instead of "${texts[0]}"`);
        }
      });
    }
    expect(wrong).toEqual([]);
  });
});
