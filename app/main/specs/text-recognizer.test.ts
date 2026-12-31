import { beforeEach, describe, expect, it, vi } from "vitest";
import { openRecognizer, recognizers } from "../src/windowing/text-recognizer";
import { windows } from "./fake-winrt";

vi.mock("koffi", async () => {
  const fake = await import("./fake-winrt");
  return { default: fake.windows.koffi };
});

const IMAGE = Buffer.from("png");
/** What the app holds between two images: the recognizer. */
const RECOGNIZER_ONLY = 1;

beforeEach(() => {
  windows.installed = ["en-US"];
  windows.ownRecognizer = false;
  windows.cancels = false;
  windows.angle = null;
  windows.asked.length = 0;
  windows.images.length = 0;
  windows.lines = [
    {
      text: "1x Chaos Orb",
      words: [
        ["1x", 0, 5, 10, 11],
        ["Chaos", 12, 4.5, 30, 10],
        ["Orb", 44, 6, 20, 12],
      ],
    },
    { text: "", words: [["I", 0, 40, 9, 9]] },
  ];
});

describe("openRecognizer", () => {
  it("reads the text of each line, with a box around all of its words", async () => {
    const read = openRecognizer("en");

    const word = { text: "I", left: 0, right: 9, top: 40, bottom: 49 };
    expect(await read(IMAGE)).toEqual([
      {
        text: "1x Chaos Orb",
        left: 0,
        right: 64,
        top: 4.5,
        bottom: 18,
        words: [
          { text: "1x", left: 0, right: 10, top: 5, bottom: 16 },
          { text: "Chaos", left: 12, right: 42, top: 4.5, bottom: 14.5 },
          { text: "Orb", left: 44, right: 64, top: 6, bottom: 18 },
        ],
      },
      { ...word, text: "", words: [word] },
    ]);
    expect(windows.images).toEqual(["png"]);
  });

  it("gives the places in its image when Windows turned it, and in one that Windows did not turn", async () => {
    const read = openRecognizer("en");
    // 10 x 10 pixels around 190, 50: 90 pixels right of the middle of the image
    windows.lines = [{ text: "Orb", words: [["Orb", 185, 45, 10, 10]] }];
    windows.angle = 0;
    const [straight] = await read(IMAGE);
    expect(straight).toMatchObject({ left: 185, right: 195, top: 45 });

    windows.angle = 30;
    const [turned] = await read(IMAGE);
    const right = 100 + 90 * Math.cos(Math.PI / 6);
    const down = 50 + 90 * Math.sin(Math.PI / 6);
    expect(turned.left).toBeCloseTo(right - 5);
    expect(turned.right).toBeCloseTo(right + 5);
    expect(turned.top).toBeCloseTo(down - 5);
    expect(turned.words[0].bottom).toBeCloseTo(down + 5);
  });

  it("releases every object and string but the recognizer after each image", async () => {
    const before = windows.held;
    const read = openRecognizer("en");
    expect(windows.held - before).toBe(RECOGNIZER_ONLY);

    await read(IMAGE);
    windows.angle = 2;
    await read(IMAGE);
    expect(windows.held - before).toBe(RECOGNIZER_ONLY);
  });

  it("throws the code of Windows for a broken image, releases everything and reads the next one", async () => {
    const before = windows.held;
    const read = openRecognizer("en");

    await expect(read(Buffer.from("broken"))).rejects.toThrow(
      "Windows failed at CreateAsync with 0x88982f50",
    );
    expect(windows.held - before).toBe(RECOGNIZER_ONLY);
    expect(await read(IMAGE)).toHaveLength(2);
  });

  it("throws when Windows cancels an operation", async () => {
    const read = openRecognizer("en");
    windows.cancels = true;

    await expect(read(IMAGE)).rejects.toThrow("Windows canceled CreateAsync");
  });

  it("takes the first installed recognizer, and one of the user's languages after them", async () => {
    windows.installed = ["de", "es"];
    openRecognizer("fr");
    expect(windows.asked).toEqual(["fr", "en-US", "en-GB", "de"]);

    windows.asked.length = 0;
    windows.installed = [];
    windows.ownRecognizer = true;
    expect(await openRecognizer("en")(IMAGE)).toHaveLength(2);
    expect(windows.asked.at(-1)).toBe("own");
  });

  it("throws the name of the language when Windows has no recognizer, and holds nothing", () => {
    const before = windows.held;
    windows.ownRecognizer = true;
    expect(() => openRecognizer("ru")).toThrow(
      "Windows has no text recognition installed for Russian",
    );
    expect(windows.asked).toEqual(["ru"]);

    windows.ownRecognizer = false;
    windows.installed = [];
    expect(() => openRecognizer("de")).toThrow("installed for English");
    expect(windows.held).toBe(before);
  });
});

describe("recognizers", () => {
  it("has the language first, and then the others with its alphabet", () => {
    const { tags, orOwn } = recognizers("en");
    expect(tags).toEqual(["en-US", "en-GB", "de", "es", "fr", "pt"]);
    expect(orOwn).toBe(true);
  });

  it.each([
    ["ru", "ru", "Russian"],
    ["ja", "ja", "Japanese"],
    ["ko", "ko", "Korean"],
    ["cmn-Hant", "zh-Hant", "Traditional Chinese"],
  ])(
    "has no other recognizer for an alphabet of its own: %s",
    (language, tag, name) => {
      expect(recognizers(language)).toEqual({
        tags: [tag],
        name,
        orOwn: false,
      });
    },
  );
});
