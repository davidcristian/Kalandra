import { beforeEach, describe, expect, it } from "vitest";
import { setupTests } from "@specs/vitest.setup";
import { init } from "@/assets/data";
import { parseClipboard } from "@/parser";
import { Greentusk } from "./items";

describe("a modifier of several lines", () => {
  beforeEach(async () => {
    setupTests();
    await init("en");
  });

  it("is read as one stat with its trade id", () => {
    const item = parseClipboard(Greentusk.rawText)._unsafeUnwrap();
    const parried = item.statsByType.find(({ stat }) =>
      stat.ref.startsWith("Engage applies Parried"),
    );

    expect(item.unknownModifiers).toEqual([]);
    expect(parried?.stat.trade.ids).toEqual({
      explicit: ["explicit.stat_1811098987"],
    });
  });
});
