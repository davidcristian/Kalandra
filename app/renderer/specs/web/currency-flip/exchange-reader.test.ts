import { describe, expect, it } from "vitest";
import type { TextLine } from "@ipc/text-reading";
import { findPair, readExchange } from "@/web/currency-flip/exchange-reader";
import type { TextImage } from "@/web/expedition-prices/reward-text-image";
import { exchangeFrame, exchangeLines, lineAt } from "./exchange";

const VIEW = { width: 2560, height: 1440, dpr: 1 };
const ITEMS = [
  "Chaos Orb",
  "Divine Orb",
  "Exalted Orb",
  "Orb of Alchemy",
  "Perfect Orb of Transmutation",
];
const itemOf = (text: string) => ITEMS.find((item) => item === text) ?? null;
const language = "en";

/** Stands in for Windows, and keeps the pictures that it gets. */
function recognizer(lines: TextLine[]) {
  const images: TextImage[] = [];
  return {
    images,
    readText: async (image: TextImage) => {
      images.push(image);
      return { lines };
    },
  };
}

describe("findPair", () => {
  it("joins a name that is on two lines", () => {
    const [first, ...others] = exchangeLines("", "Divine Orb").filter(
      ({ text }) => text === "" || text === "Divine Orb",
    );
    const lines = [
      lineAt({ ...first, text: "Transmutation", top: 290, bottom: 308 }),
      lineAt({ ...first, text: "Perfect Orb of", top: 266, bottom: 284 }),
      ...others,
    ];
    expect(findPair(lines, 1440, itemOf)).toMatchObject({
      want: "Perfect Orb of Transmutation",
      have: "Divine Orb",
    });
  });

  it("leaves out the name of an NPC that Windows joined with the item's name", () => {
    // The words that Windows read in a capture of the exchange in a hideout
    const word = (text: string, left: number, right: number, top: number) => ({
      text,
      left,
      right,
      top,
      bottom: top + 19,
    });
    const lines = [
      [
        word("SEBASTIAN", 158, 283, 295),
        word("C,'", 293, 322, 295),
        word("Perfect", 417, 486, 298),
        word("Orb", 494, 529, 298),
        word("of", 537, 559, 298),
      ],
      [word("Transmutation", 415, 557, 326)],
      [word("13", 672, 689, 314)],
      [word("Divine", 1081, 1142, 311), word("Orb", 1149, 1184, 311)],
    ].map((words) => ({
      ...words[0],
      right: words[words.length - 1].right,
      text: words.map(({ text }) => text).join(" "),
      words,
    }));
    expect(findPair(lines, 1440, itemOf)).toMatchObject({
      want: "Perfect Orb of Transmutation",
      have: "Divine Orb",
    });
  });

  it.each(["IIITransmutation", "lilTransmutation"])(
    "leaves out the tier on the icon, read as %s",
    (text) => {
      const [first, ...others] = exchangeLines("", "Divine Orb").filter(
        (line) => line.text === "" || line.text === "Divine Orb",
      );
      const lines = [
        lineAt({ ...first, text: "Perfect Orb of", top: 266, bottom: 284 }),
        lineAt({
          ...first,
          left: first.left - 19,
          text,
          top: 290,
          bottom: 308,
        }),
        ...others,
      ];
      expect(findPair(lines, 1440, itemOf)?.want).toBe(
        "Perfect Orb of Transmutation",
      );
    },
  );

  // Both shorter names are items too, and just as far apart
  it("takes no name from the second word on, when Windows read the first one wrong", () => {
    const pairOf = (...names: string[]) => {
      const lines = names.map((text, i) => {
        const left = 400 + i * 665;
        const right = left + text.length * 10;
        return lineAt({ text, left, right, top: 300, bottom: 320 });
      });
      return findPair(lines, 1440, itemOf);
    };
    expect(pairOf("Exalted Orb", "Chaos Orb")).toMatchObject({
      want: "Exalted Orb",
      have: "Chaos Orb",
    });
    expect(pairOf("Gneater Exalted Orb", "Perfect Chaos Orb")).toBeNull();
  });

  it("finds none when a name is no item, or the names are not in one row", () => {
    const lines = exchangeLines("Divine Orb", "Doryani");
    expect(findPair(lines, 1440, itemOf)).toBeNull();
    const moved = exchangeLines("Divine Orb", "Orb of Alchemy").map((line) =>
      line.text === "Divine Orb"
        ? lineAt({ ...line, top: line.top + 26, bottom: line.bottom + 26 })
        : line,
    );
    expect(findPair(moved, 1440, itemOf)).toBeNull();
  });
});

describe("readExchange", () => {
  it("reads the pair and the market ratio of a capture", async () => {
    const { images, readText } = recognizer(
      exchangeLines("Divine Orb", "Orb of Alchemy"),
    );
    const found = await readExchange(exchangeFrame(), VIEW, {
      readText,
      itemOf,
      language,
    });
    expect(found).toMatchObject({
      want: "Divine Orb",
      have: "Orb of Alchemy",
      ratio: { want: 1, have: 320 },
    });
    expect(found?.window.left).toBeCloseTo(301, 0);
    expect(found?.window.width).toBeCloseTo(1043, 0);
    // The chat, in the lower half of the game window, is not in the picture
    expect(images).toHaveLength(1);
    expect(images[0]).toMatchObject({ width: 2560, height: 720 });
  });

  it("gives the place of the window at another display scale and below a title bar", async () => {
    const lines = exchangeLines("Divine Orb", "Orb of Alchemy");
    const read = async (titleBar: number, view: typeof VIEW) => {
      const moved = lines.map(({ text, left, right, top, bottom }) =>
        lineAt({
          text,
          left,
          right,
          top: top + titleBar,
          bottom: bottom + titleBar,
        }),
      );
      const { readText } = recognizer(moved);
      return await readExchange(exchangeFrame(titleBar), view, {
        readText,
        itemOf,
        language,
      });
    };
    const plain = await read(0, VIEW);
    const windowed = await read(31, VIEW);
    expect(windowed).toEqual(plain);

    const scaled = await read(0, { width: 2048, height: 1152, dpr: 1.25 });
    expect(scaled?.ratio).toEqual({ want: 1, have: 320 });
    for (const side of ["left", "top", "width"] as const) {
      const place = Number(plain?.window[side]);
      expect(scaled?.window[side]).toBeCloseTo(place / 1.25);
    }
  });

  it("keeps the pair without a ratio that it cannot read", async () => {
    const { readText } = recognizer(
      exchangeLines("Divine Orb", "Orb of Alchemy"),
    );
    const { size, read } = exchangeFrame();
    const covered = (area: Parameters<typeof read>[0]) => {
      const { width, height, data } = read(area);
      return { width, height, data: data.map(() => 40) };
    };
    const frame = { size, read: covered };
    const found = await readExchange(frame, VIEW, {
      readText,
      itemOf,
      language,
    });
    expect(found).toMatchObject({ want: "Divine Orb", ratio: null });
  });

  it.each([
    ["Perfect Orb of", "Divine Orb", 402],
    ["Divine Orb", "Perfect Orb of", 1067],
  ])(
    "reads the box of a name again when Windows left out a line of it: %s / %s",
    async (want, have, left) => {
      const images: TextImage[] = [];
      const readText = async (image: TextImage) => {
        images.push(image);
        const [name] = exchangeLines("Perfect Orb of Transmutation", "");
        const isBox = images.length > 1;
        return {
          lines: isBox
            ? [{ ...name, text: "Perfect Orb of Transmutation" }]
            : exchangeLines(want, have),
        };
      };
      const frame = exchangeFrame();
      const found = await readExchange(frame, VIEW, {
        readText,
        itemOf,
        language,
      });
      expect([found?.want, found?.have].sort()).toEqual([
        "Divine Orb",
        "Perfect Orb of Transmutation",
      ]);
      expect(found?.ratio).toEqual({ want: 1, have: 320 });
      expect(images).toHaveLength(2);
      // The box starts right before the name, after the icon, at twice its size
      const { width, height, data } = images[1];
      expect([width, height]).toEqual([490, 120]);
      const whole = frame.read({ width: 2560, height: 720, scale: 1 });
      const at = (y: number, x: number) => whole.data[(y * 2560 + x) * 4];
      expect(data[(60 * width + 100) * 4]).toBe(at(288, left - 3 + 50));
    },
  );

  it("finds none when the second reading of a name is no item either", async () => {
    const { images, readText } = recognizer(
      exchangeLines("Divine Orb", "Doryani"),
    );
    const found = await readExchange(exchangeFrame(), VIEW, {
      readText,
      itemOf,
      language,
    });
    expect(found).toBeNull();
    expect(images).toHaveLength(2);
  });

  it("throws what the text recognition could not do", async () => {
    await expect(
      readExchange(exchangeFrame(), VIEW, {
        readText: async () => ({ error: "no language" }),
        itemOf,
        language,
      }),
    ).rejects.toThrow("no language");
  });
});
