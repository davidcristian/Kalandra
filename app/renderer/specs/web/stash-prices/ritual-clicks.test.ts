import { beforeEach, describe, expect, it } from "vitest";
import { init } from "@/assets/data";
import {
  HypnoticKnuckle,
  RareGoldRing,
  RareManaBoots,
  UniqueItem,
  WandRareItem,
} from "@specs/Parser/items";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import type { ParsedItem } from "@/parser";
import type { ItemPlace } from "@/web/stash-prices/picture-items";
import { createPicturePricer } from "@/web/stash-prices/picture-pricer";
import { itemId } from "@/web/stash-prices/pricing-mode";
import { createRitualClicks } from "@/web/stash-prices/ritual-clicks";
import { RITUAL_PLACES, ritualGrid } from "@/web/stash-prices/ritual-grid";
import { isIn } from "@/web/stash-prices/ritual-items";
import { createSearchQueue } from "@/web/stash-prices/search-queue";
import { createStashDetector } from "@/web/stash-prices/stash-detector";
import { type DrawnItem, drawItems } from "./drawn-items";
import { fakeFrame } from "./fake-capture";
import { SyntheticFrame } from "./synthetic-stash";

const VIEW = { width: 1920, height: 1080, dpr: 1 };
const GRID = ritualGrid(VIEW, RITUAL_PLACES[0]);

/** Boots over gloves, each 2 x 2 cells, whose art meets, so that the picture shows one item of 2 x 4. */
const JOINED: DrawnItem[] = [
  { x: 0, y: 0, w: 2, h: 4, background: "blue", art: [[0.3, 0.3, 1.7, 3.7]] },
];
const RING: DrawnItem = {
  ...{ x: 5, y: 5, w: 1, h: 1 },
  background: "blue",
  art: [[0.2, 0.2, 0.8, 0.8]],
};

const [BOOTS, GLOVES, VEST, GOLD_RING, WAND] = [
  RareManaBoots,
  HypnoticKnuckle,
  UniqueItem,
  RareGoldRing,
  WandRareItem,
].map(({ rawText }) => rawText);
const VALUES = new Map([
  [BOOTS, 1],
  [GLOVES, 2],
  [VEST, 3],
  [GOLD_RING, 4],
  [WAND, 5],
]);

const show = ({ x, y, w, h }: ItemPlace) => `${x},${y} ${w}x${h}`;

beforeEach(async () => {
  setupTests();
  await init("en");
});

/** Shows a Ritual with the items in its picture. `VALUES` has the prices. */
function start(items: DrawnItem[], file: Promise<void> | null = null) {
  const detector = createStashDetector({
    correction: () => ({ unit: "px", left: 0, top: 0, cell: 0 }),
    viewport: () => VIEW,
    stashOn: () => true,
    ritualOn: () => true,
  });
  const image = drawItems(
    new SyntheticFrame(VIEW.width, VIEW.height).gameWorld().stash(GRID, 12, []),
    GRID,
    items,
  );
  const read = () => detector.showRitual(fakeFrame(image));
  expect(read()).toBe(true);

  const pricer = createPicturePricer({
    leagueId: () => "Standard",
    priceFile: () => file,
    withoutSearch: ({ rawText }) => {
      const value = VALUES.get(rawText) ?? 0;
      return {
        ...{ status: "priced", value, low: value, high: value },
        ...{ reliability: "high", source: "listings" },
      };
    },
    queue: createSearchQueue<ParsedItem>({
      keyOf: (item) => item.rawText,
      label: "an item",
      leagueId: () => "Standard",
      pause: () => null,
      search: async () => ({ status: "too-few" }),
      log: () => {},
    }),
  });
  const clicks = createRitualClicks(detector, pricer);

  /** Starts the copy of the item at a cell, and returns a function that ends it with the text. */
  const click = (x: number, y: number) => {
    const isAt = (place: ItemPlace) => isIn({ x, y }, place);
    if (!detector.state.items.some(isAt)) clicks.add({ x, y });
    const box = present(detector.state.items.find(isAt));
    pricer.startCopy(itemId(box));
    return (text: string | null, { isLast = true, to = { x, y } } = {}) => {
      clicks.copied(box, text, [{ x, y }, to], isLast);
    };
  };
  return {
    read,
    click,
    boxes: () => detector.state.items.map(show),
    /** The value of each priced item, and the status of the others. */
    prices: () =>
      Object.fromEntries(
        [...pricer.prices.value].map(([id, price]) => [
          id,
          price.status === "priced" ? price.value : price.status,
        ]),
      ),
  };
}

describe("the clicks in a Ritual", () => {
  it("split a box of two items at the first one, and keep each price at its item", () => {
    const { boxes, click, prices } = start([...JOINED, RING]);
    expect(boxes()).toEqual(["0,0 2x4", "5,5 1x1"]);
    click(5, 5)(GOLD_RING);

    click(1, 3)(GLOVES);
    expect(boxes()).toEqual(["0,0 2x2", "0,2 2x2", "5,5 1x1"]);
    expect(prices()).toEqual({ "item-0-2": 2, "item-5-5": 4 });

    click(0, 0)(BOOTS);
    expect(prices()).toEqual({ "item-0-0": 1, "item-0-2": 2, "item-5-5": 4 });
  });

  it("add an item that the picture does not show, with its whole size", () => {
    const { boxes, click, prices } = start([RING]);

    click(11, 9)(VEST);

    expect(boxes()).toEqual(["5,5 1x1", "10,7 2x3"]);
    expect(prices()).toEqual({ "item-10-7": 3 });
  });

  it("leave nothing on a cell without an item", () => {
    const { boxes, click, prices } = start([RING]);

    click(8, 8)(null);

    expect(boxes()).toEqual(["5,5 1x1"]);
    expect(prices()).toEqual({});
  });

  it("price nothing when the mouse went on in a box that was wrong, but do in a right one", () => {
    const joined = start(JOINED);
    joined.click(0, 0)(GLOVES, { to: { x: 0, y: 3 } });
    expect(joined.boxes()).toEqual(["0,0 2x4"]);
    expect(joined.prices()).toEqual({ "item-0-0": "failed" });

    const right = start([{ ...JOINED[0], h: 2, art: [[0.3, 0.3, 1.7, 1.7]] }]);
    right.click(0, 0)(BOOTS, { to: { x: 1, y: 1 } });
    expect(right.boxes()).toEqual(["0,0 2x2"]);
    expect(right.prices()).toEqual({ "item-0-0": 1 });
  });

  it("price an item whose mouse went on in a box of its size, but do not take the first cell for its place", () => {
    const wide = (y: number, h: number): DrawnItem => ({
      ...{ x: 3, y, w: 2, h },
      background: "blue",
      art: [[0.2, 0.2, 1.8, h - 0.2]],
    });
    const { boxes, click, prices } = start([
      wide(0, 1),
      wide(1, 2),
      wide(3, 1),
    ]);
    expect(boxes()).toEqual(["3,0 2x1", "3,1 2x2", "3,3 2x1"]);

    click(3, 1)(GLOVES, { to: { x: 3, y: 2 } });
    expect(prices()).toEqual({ "item-3-1": 2 });
    click(3, 0)(BOOTS);
    click(3, 3)(GLOVES);
    expect(boxes()).toEqual(["3,0 2x2", "3,2 2x2"]);
    expect(prices()).toEqual({ "item-3-0": 1, "item-3-2": 2 });
  });

  it("change no box until the last copy ends, whose answers have the ids of the old boxes", () => {
    const { boxes, click, prices } = start([...JOINED, RING]);
    const gloves = click(0, 2);
    const ring = click(5, 5);

    gloves(GLOVES, { isLast: false });
    expect(boxes()).toEqual(["0,0 2x4", "5,5 1x1"]);
    ring(null);

    expect(boxes()).toEqual(["0,0 2x2", "0,2 2x2", "5,5 1x1"]);
    expect(prices()).toEqual({ "item-0-2": 2, "item-5-5": "failed" });
  });

  it("price an item whose box moved while the price file loaded", async () => {
    let loaded = () => {};
    const file = new Promise<void>((resolve) => (loaded = resolve));
    const { click, prices } = start(JOINED, file);

    click(0, 2)(GLOVES);
    expect(prices()).toEqual({ "item-0-2": "pricing" });
    loaded();
    await file;

    expect(prices()).toEqual({ "item-0-2": 2 });
  });

  it("join the boxes of one item, with its price and not the failed copy of another part", () => {
    const { boxes, click, prices } = start([
      RING,
      { ...RING, y: 6 },
      { ...RING, y: 7 },
    ]);
    const end = click(5, 7);
    const top = click(5, 5);
    end(WAND, { isLast: false });
    top(null);

    expect(boxes()).toEqual(["5,5 1x3"]);
    expect(prices()).toEqual({ "item-5-5": 5 });
  });

  it("change nothing in the next picture", () => {
    const { boxes, click, read } = start([...JOINED, RING]);
    click(0, 3)(GLOVES);
    expect(boxes()).toEqual(["0,0 2x2", "0,2 2x2", "5,5 1x1"]);

    read();
    click(5, 5)(GOLD_RING);
    expect(boxes()).toEqual(["0,0 2x4", "5,5 1x1"]);
  });
});
