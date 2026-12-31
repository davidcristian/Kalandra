import { globSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { present } from "@specs/present";
import { makeConfigReactive, setupTests } from "@specs/vitest.setup";
import { AppConfig } from "@/web/Config";
import { connectAppearance, FONTS, THEMES } from "@/web/settings/appearance";

const css = (name: string) =>
  readFileSync(new URL(`../../../src/assets/${name}`, import.meta.url), "utf8");

/** Returns the variables that the rule of a selector sets. */
function variables(file: string, selector: string): Map<string, string> {
  const [, body] = present(file.split(`${selector} {`)[1]?.match(/^([^}]*)}/));
  return new Map(
    [...body.matchAll(/--([\w-]+): ([^;]+);/g)].map(([, name, value]) => [
      name,
      value,
    ]),
  );
}

/** Returns the relative luminance of a color, as WCAG 2 defines it. */
function luminance(color: string): number {
  const [r, g, b] = color.split(" ").map((channel) => {
    const value = Number(channel) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Returns the WCAG 2 contrast ratio between two relative luminances. */
function contrast(first: number, second: number): number {
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

const themeColors = (theme: string) => {
  const colors = variables(
    css("themes.css"),
    theme === "slate" ? ":root" : `[data-theme="${theme}"]`,
  );
  return {
    grays: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((step) =>
      luminance(present(colors.get(`gray-${step}00`))),
    ),
    fire: luminance(present(colors.get("fire"))),
  };
};

/** Returns each list of classes in the components, from a class attribute or an @apply. */
function classRules(): Array<{ name: string; rule: string }> {
  const src = new URL("../../../src/", import.meta.url);
  return globSync("**/*.vue", { cwd: src }).flatMap((name) =>
    [
      ...readFileSync(
        new URL(name.replaceAll("\\", "/"), src),
        "utf8",
      ).matchAll(/class="([^"]*)"|@apply ([^;]*);/g),
    ].map(([, classes, applied]) => ({ name, rule: classes ?? applied })),
  );
}

/** Returns each text color that a list of classes sets together with a gray background, also for a hover. */
function textOnGray() {
  // Each quoted text of a :class binding is a list of its own
  const lists = classRules().flatMap(({ name, rule }) =>
    rule.split("'").map((classes) => ({ name, classes })),
  );
  return lists.flatMap(({ name, classes }) =>
    [...classes.matchAll(/(?<![^\s:])bg-(gray-\d00)(?!\S)/g)].flatMap(
      ([, background]) =>
        [
          ...classes.matchAll(/(?<![^\s:])text-(gray-\d00|white|black)(?!\S)/g),
        ].map(([, text]) => ({ name, text, background })),
    ),
  );
}

describe("the color themes", () => {
  it.each(THEMES)("%s has nine grays, from light to dark", (theme) => {
    const { grays } = themeColors(theme);

    expect(grays).not.toContain(Number.NaN);
    expect(grays).toEqual(grays.toSorted((a, b) => b - a));
    expect(new Set(grays).size).toBe(9);
  });

  // slate keeps the colors from before the themes, whose darkest text has a contrast of 3
  it.each(THEMES.filter((theme) => theme !== "slate"))(
    "%s meets the contrast and surface separation limits",
    (theme) => {
      const { grays, fire } = themeColors(theme);
      const [g400, g700, g800, g900] = [grays[3], grays[6], grays[7], grays[8]];

      for (const text of grays.slice(0, 6)) {
        expect(contrast(text, g800)).toBeGreaterThanOrEqual(4.5);
      }
      for (const text of grays.slice(0, 5)) {
        expect(contrast(text, g700)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(fire, g700)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(g900, g400)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(g800, g900)).toBeGreaterThanOrEqual(1.15);
      expect(contrast(g700, g800)).toBeGreaterThanOrEqual(1.25);
    },
  );

  // Such as the text of a selected or hovered button, whose background can be a gray meant for text
  it.each(THEMES.filter((theme) => theme !== "slate"))(
    "%s keeps text readable on each gray background",
    (theme) => {
      const { grays } = themeColors(theme);
      const colors = new Map([
        ["white", 1],
        ["black", 0],
        ...grays.map((gray, i) => [`gray-${i + 1}00`, gray] as const),
      ]);
      const pairs = textOnGray();
      expect(pairs.length).toBeGreaterThan(20);

      const isHard = (text: string, background: string) =>
        contrast(present(colors.get(text)), present(colors.get(background))) <
        4.5;
      expect(
        pairs.filter(({ text, background }) => isHard(text, background)),
      ).toEqual([]);
    },
  );
});

// The new themes have darker backgrounds than slate, so this text would be hard to read in them
it("has no text darker than gray-600 on a dark gray, or in an empty field", () => {
  const rules = classRules();
  expect(rules.length).toBeGreaterThan(1000);

  const dark = /(^|\s)text-(black|gray-[789]00)(\s|$)/;
  const isOnLight = (rule: string) => /(^|\s)bg-(?!gray-[6-9]00)/.test(rule);
  const isAlone = (rule: string) => rule.trim() === "text-black";
  expect(
    rules.filter(
      ({ rule }) => dark.test(rule) && !isOnLight(rule) && !isAlone(rule),
    ),
  ).toEqual([]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("sets the theme and the font on the root element, and again when they change", async () => {
  const dataset: Record<string, string> = {};
  vi.stubGlobal("document", { documentElement: { dataset } });
  setupTests({ theme: "midnight", fontFamily: "exo2" });
  makeConfigReactive();
  connectAppearance();
  expect(dataset).toEqual({ theme: "midnight", font: "exo2" });

  AppConfig().theme = "ember";
  AppConfig().fontFamily = "system";
  await nextTick();

  expect(dataset).toEqual({ theme: "ember", font: "system" });
});

it.each(FONTS)("the font %s sets both font families", (font) => {
  const selector = font === "fontin" ? ":root" : `[data-font="${font}"]`;

  expect([...variables(css("font.css"), selector).keys()]).toEqual([
    "font-poe",
    "font-poe-sc",
  ]);
});
