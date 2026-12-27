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
  windows.asked.length = 0;
  windows.images.length = 0;
  windows.lines = [
    {
      text: "1x Chaos Orb",
      words: [
        [0, 5, 10, 11],
        [12, 4.5, 30, 10],
        [44, 6, 20, 12],
      ],
    },
    { text: "", words: [[0, 40, 9, 9]] },
  ];
});

describe("openRecognizer", () => {
  it("reads the text of each line, with a box around all of its words", async () => {
    const read = openRecognizer("en");

    expect(await read(IMAGE)).toEqual([
      { text: "1x Chaos Orb", top: 4.5, bottom: 18 },
      { text: "", top: 40, bottom: 49 },
    ]);
    expect(windows.images).toEqual(["png"]);
  });

  it("releases every object and string but the recognizer after each image", async () => {
    const before = windows.held;
    const read = openRecognizer("en");
    expect(windows.held - before).toBe(RECOGNIZER_ONLY);

    await read(IMAGE);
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
