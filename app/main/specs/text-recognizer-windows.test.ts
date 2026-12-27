import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const CAPTURES = "../../renderer/specs/web/expedition-prices";

// koffi loads parts of Windows, which no other system has
describe.runIf(process.platform === "win32")("the real Windows", () => {
  it("reads the rewards of a capture of the game, and fails for a broken image", async () => {
    const { openRecognizer } = await import("../src/windowing/text-recognizer");
    const read = openRecognizer("en");
    const capture = path.join(__dirname, CAPTURES, "panel-1440.png");

    const lines = await read(fs.readFileSync(capture));
    expect(lines.map(({ text }) => text.replace(/^\S+ /, ""))).toEqual([
      "Rune of Renown",
      "Lesser Ward Rune",
      "Lesser Mind Rune",
      "Artificer's Orb",
    ]);
    for (const { top, bottom } of lines) {
      expect(bottom - top).toBeGreaterThan(15);
      expect(bottom - top).toBeLessThan(40);
    }
    await expect(read(Buffer.from("no image"))).rejects.toThrow("0x88982f50");
  });
});
