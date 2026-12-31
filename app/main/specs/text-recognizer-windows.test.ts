import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const CAPTURES = "../../renderer/specs/web";

// koffi loads parts of Windows, which no other system has
describe.runIf(process.platform === "win32")("the real Windows", () => {
  it("reads the rewards of a capture of the game, and fails for a broken image", async () => {
    const { openRecognizer } = await import("../src/windowing/text-recognizer");
    const read = openRecognizer("en");
    const capture = path.join(
      __dirname,
      CAPTURES,
      "expedition-prices/panel-1440.png",
    );

    const lines = await read(fs.readFileSync(capture));
    expect(lines.map(({ text }) => text.replace(/^\S+ /, ""))).toEqual([
      "Rune of Renown",
      "Lesser Ward Rune",
      "Lesser Mind Rune",
      "Artificer's Orb",
    ]);
    for (const { text, top, bottom, words } of lines) {
      expect(bottom - top).toBeGreaterThan(15);
      expect(bottom - top).toBeLessThan(40);
      expect(words.map((word) => word.text).join(" ")).toBe(text);
      const lefts = words.map(({ left }) => left);
      expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
    }
    await expect(read(Buffer.from("no image"))).rejects.toThrow("0x88982f50");
  });

  it("gives the place of each word in a capture of the Currency Exchange", async () => {
    const { openRecognizer } = await import("../src/windowing/text-recognizer");
    const read = openRecognizer("en");
    const capture = path.join(
      __dirname,
      CAPTURES,
      "currency-flip/exchange-1440.png",
    );

    const words = (await read(fs.readFileSync(capture))).flatMap(
      (line) => line.words,
    );
    const placeOf = (text: string) => words.find((word) => word.text === text);
    // Measured in the capture: the first pixels of the D and of the A
    expect(placeOf("Divine")?.left).toBeCloseTo(102, -1);
    expect(placeOf("Alchemy")?.left).toBeCloseTo(837, -1);
    expect(placeOf("Divine")?.top).toBeCloseTo(98, -1);
  });
});
