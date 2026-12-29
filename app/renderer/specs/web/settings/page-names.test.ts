import { describe, expect, it } from "vitest";
import { readMessages, TRANSLATIONS } from "../app-i18n";

/** The texts that send the user to the page of the price overlay by its name. */
const POINTERS = ["price_overlay.needs_switch", "appraiser.blocked"];

describe("the page of the price overlay", () => {
  it("is called Appraiser Overlay in the menu", () => {
    expect(readMessages("en").get("price_overlay.name")).toBe(
      "Appraiser Overlay",
    );
  });

  it.each(["en", ...TRANSLATIONS])(
    "has the name of its menu entry in each text that names it, in %s",
    (lang) => {
      const messages = readMessages(lang);
      const name =
        messages.get("price_overlay.name") ??
        readMessages("en").get("price_overlay.name");
      expect(name).toBeTruthy();
      for (const key of POINTERS) {
        const text = messages.get(key);
        if (text !== undefined) expect(text, key).toContain(name);
      }
    },
  );

  it("has both texts that name it in English", () => {
    const english = readMessages("en");
    expect(POINTERS.filter((key) => !english.has(key))).toEqual([]);
  });
});
