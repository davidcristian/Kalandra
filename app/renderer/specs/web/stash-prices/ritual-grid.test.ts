import { describe, expect, it } from "vitest";
import { readGridLayout, readGridPlace } from "@/web/stash-prices/grid-lines";
import {
  RITUAL_PLACES,
  RITUAL_SIZE,
  ritualGrid,
} from "@/web/stash-prices/ritual-grid";
import {
  classifyCells,
  type PixelImage,
} from "@/web/stash-prices/cell-classifier";
import { createPlaceCost } from "@/web/stash-prices/place-cost";
import type { ItemPlace } from "@/web/stash-prices/picture-items";
import {
  type ClickedItem,
  findRitualItems,
} from "@/web/stash-prices/ritual-items";
import {
  type Grid,
  type GridCorrection,
  QUAD_SIDE,
  sampleArea,
  scaleGrid,
  stashGrid,
  type TabLayout,
} from "@/web/stash-prices/stash-grid";
import { drawScaled } from "./fake-capture";
import { realRitual, realRitualShield, realTab } from "./grid-captures";
import { drawDeferred, type DrawnItem, drawItems } from "./drawn-items";
import { mixColors } from "./mix-colors";
import { DRAWING_MS, SyntheticFrame } from "./synthetic-stash";

const VIEW = { width: 2000, height: 1124, dpr: 1 };
const NONE: GridCorrection = { unit: "px", left: 0, top: 0, cell: 0 };

describe("the Favours window of a Ritual", () => {
  const WITH_TRIBUTE = [
    "0,0 1x1",
    "1,0 1x1",
    "2,0 1x4",
    "0,1 2x3",
    "0,4 1x1",
    "0,5 2x3",
    "0,8 1x1",
    "0,9 1x1",
  ];
  const WITHOUT_TRIBUTE = [
    "0,0 1x1",
    "1,0 1x1",
    "0,1 1x1",
    "0,2 2x2",
    "0,4 1x4",
    "1,4 2x3",
    "0,8 2x2",
  ];

  it.each([
    ["keyboard", WITH_TRIBUTE, false],
    ["keyboard", WITH_TRIBUTE, true],
    ["controller", WITH_TRIBUTE, false],
    ["controller", WITH_TRIBUTE, true],
    ["no-tribute", WITHOUT_TRIBUTE, false],
    ["no-tribute", WITHOUT_TRIBUTE, true],
  ] as const)(
    "is found with its items, each of them whole: %s, %s, captured: %s",
    (shown, found, isCaptured) => {
      const { image: screenshot, gridOf } = realRitual(shown);
      const image = isCaptured ? mixColors(screenshot, 0, 0) : screenshot;
      const place = readGridPlace(image, RITUAL_PLACES, gridOf, RITUAL_SIZE);

      expect(place?.controller).toBe(shown === "controller");
      // The crop ends in column 7
      const items = findRitualItems(
        image,
        gridOf(place ?? RITUAL_PLACES[0]),
      ).filter(({ x }) => x < 7);
      expect(items.map(({ x, y, w, h }) => `${x},${y} ${w}x${h}`)).toEqual(
        found,
      );
    },
  );

  it.each([false, true])(
    "has one place for a shield whose art covers its last corner, at the size that the app reads, captured: %s",
    (isCaptured) => {
      const { image: screenshot, grid } = realRitualShield();
      const image = isCaptured ? mixColors(screenshot, 0, 0) : screenshot;
      const { width, height } = image;
      const { scale } = sampleArea(image, grid);
      const items = findRitualItems(
        drawScaled(image, { width, height, scale }),
        scaleGrid(grid, scale),
      );

      expect(items.map(({ x, y, w, h }) => `${x},${y} ${w}x${h}`)).toEqual([
        "0,0 2x2",
        "2,0 2x3",
        "0,2 1x1",
        "0,3 2x3",
        "0,6 2x2",
        "0,8 1x1",
        "0,9 1x1",
      ]);
    },
  );

  const show = ({ x, y, w, h }: ItemPlace) => `${x},${y} ${w}x${h}`;
  /** Returns the places in a real window with more drawn into its empty cells, without those of its own items. */
  const findDrawn = (
    draw: (image: PixelImage, grid: Grid) => PixelImage,
    isCaptured: boolean,
    move = 0,
    clicked: ClickedItem[] = [],
  ) => {
    const { image: screenshot, gridOf } = realRitual("keyboard");
    const grid = gridOf(RITUAL_PLACES[0]);
    const drawn = draw(screenshot, grid);
    const image = isCaptured ? mixColors(drawn, 0, 0) : drawn;
    const { width, height } = image;
    const { scale } = sampleArea(image, grid);
    const places = findRitualItems(
      drawScaled(image, { width, height, scale }),
      scaleGrid({ ...grid, left: grid.left + move }, scale),
      clicked,
    );
    const inCrop = places.filter(({ x }) => x < 7).map(show);
    expect(inCrop).toEqual(expect.arrayContaining(WITH_TRIBUTE));
    return inCrop.filter((place) => !WITH_TRIBUTE.includes(place)).sort();
  };

  const single = (x: number, y: number) => ({ x, y, w: 1, h: 1 });
  it.each([
    ["small ones", [single(1, 8), single(1, 9), single(2, 8), single(2, 9)], 0],
    [
      "one of each size",
      [
        { x: 3, y: 0, w: 2, h: 4 },
        { x: 5, y: 0, w: 2, h: 3 },
        { x: 5, y: 3, w: 2, h: 2 },
        { x: 3, y: 4, w: 2, h: 1 },
        { x: 3, y: 5, w: 1, h: 4 },
        { x: 4, y: 5, w: 1, h: 3 },
        { x: 5, y: 5, w: 1, h: 2 },
        single(6, 5),
        single(6, 6),
      ],
      0,
    ],
    [
      "a window full of them, whose frames are brighter than its lines",
      Array.from({ length: 40 }, (_, at) =>
        single(3 + (at % 4), Math.floor(at / 4)),
      ),
      0,
    ],
    [
      "a window full of them, with the grid a pixel off its lines",
      Array.from({ length: 40 }, (_, at) =>
        single(3 + (at % 4), Math.floor(at / 4)),
      ),
      1,
    ],
  ] as const)(
    "has one place for each deferred item, whose frame and art cover its background: %s",
    (_, deferred, move) => {
      for (const isCaptured of [false, true]) {
        const found = findDrawn(
          (image, grid) => drawDeferred(image, grid, deferred),
          isCaptured,
          move,
        );
        expect(found).toEqual(deferred.map(show).sort());
      }
    },
  );

  it("has one place for a large deferred item with a line in its art like the frame of a small one", () => {
    const large = { x: 3, y: 0, w: 2, h: 4 };
    const found = findDrawn(
      (image, grid) =>
        drawDeferred(drawDeferred(image, grid, [large]), grid, [single(3, 0)]),
      false,
    );

    expect(found).toEqual([show(large)]);
  });

  /** A small item with its art in the middle. */
  const small = (x: number, y: number): DrawnItem => ({
    ...single(x, y),
    background: "blue",
    art: [[0.2, 0.2, 0.8, 0.8]],
  });
  it.each<[string, DrawnItem[]]>([
    [
      "a thin weapon, whose art is away from most lines and cells",
      [
        {
          ...{ x: 3, y: 0, w: 2, h: 4 },
          background: "red",
          art: [
            [1.2, 0.2, 1.8, 0.85],
            [1.15, 1.15, 1.35, 1.85],
            [0.6, 2.15, 0.85, 2.85],
            [0.2, 3.15, 0.5, 3.8],
          ],
        },
      ],
    ],
    [
      "four small items in a square",
      [small(3, 0), small(4, 0), small(3, 1), small(4, 1)],
    ],
    [
      "two rings whose tips meet",
      [
        { ...small(3, 0), art: [...small(3, 0).art, [0.8, 0.45, 1, 0.57]] },
        { ...small(4, 0), art: [...small(4, 0).art, [0, 0.45, 0.2, 0.57]] },
      ],
    ],
    [
      "a window full of items with a bright left edge, like a line",
      Array.from({ length: 40 }, (_, at) => ({
        ...small(3 + (at % 4), Math.floor(at / 4)),
        art: [
          [0.06, 0.1, 0.12, 0.9],
          [0.2, 0.2, 0.94, 0.8],
        ],
      })),
    ],
    [
      "boots with only a strap between them",
      [
        {
          ...{ x: 3, y: 0, w: 2, h: 2 },
          background: "blue",
          art: [
            [0.2, 0.2, 0.8, 1.8],
            [1.2, 0.2, 1.8, 1.8],
            [0.8, 1.4, 1.2, 1.47],
          ],
        },
      ],
    ],
    [
      "a gray deferred item that hides its background",
      [
        {
          ...single(3, 0),
          background: "gray",
          art: [[0.2, 0.2, 0.8, 0.8]],
        },
      ],
    ],
    [
      "a belt over two rings",
      [
        {
          ...{ x: 3, y: 0, w: 2, h: 1 },
          background: "blue",
          art: [[0.2, 0.3, 1.8, 0.7]],
        },
        small(3, 1),
        small(4, 1),
      ],
    ],
    [
      "two items with other backgrounds, whose art touches",
      [
        {
          ...single(3, 0),
          background: "red",
          art: [[0.2, 0.2, 1, 0.8]],
        },
        {
          ...single(4, 0),
          background: "blue",
          art: [[0, 0.2, 0.8, 0.8]],
        },
      ],
    ],
    [
      "a weapon in two parts over a small item",
      [
        {
          ...{ x: 3, y: 0, w: 1, h: 3 },
          background: "blue",
          art: [
            [0.3, 0.5, 0.7, 0.95],
            [0.3, 1.05, 0.7, 2.5],
          ],
        },
        small(3, 3),
      ],
    ],
    [
      "two items beside each other whose art is large",
      [
        {
          ...{ x: 3, y: 0, w: 2, h: 2 },
          background: "blue",
          art: [[0.15, 0.15, 1.85, 1.85]],
        },
        {
          ...{ x: 3, y: 2, w: 2, h: 2 },
          background: "blue",
          art: [[0.15, 0.15, 1.85, 1.85]],
        },
      ],
    ],
  ])("has one place for each item without ornaments: %s", (_, items) => {
    for (const isCaptured of [false, true]) {
      const found = findDrawn(
        (image, grid) => drawItems(image, grid, items),
        isCaptured,
      );
      expect(found).toEqual(items.map(show).sort());
    }
  });

  const dark = (x: number, y: number): DrawnItem => ({
    ...small(x, y),
    art: [],
  });
  /** An item two cells wide with its art in the middle. */
  const wide = (y: number, h: number): DrawnItem => ({
    ...{ x: 3, y, w: 2, h },
    background: "blue",
    art: [[0.2, 0.2, 1.8, h - 0.2]],
  });
  it.each<
    [string, DrawnItem[], ItemPlace[], string[], ClickedItem[], string[]]
  >([
    [
      "an item that looks like two",
      [small(3, 0), small(3, 1)],
      [],
      ["3,0 1x1", "3,1 1x1"],
      [{ x: 3, y: 1, w: 1, h: 2, text: "flask" }],
      ["3,0 1x2"],
    ],
    [
      "two items of one size that look like one between them",
      [wide(0, 1), wide(1, 2), wide(3, 1)],
      [],
      ["3,0 2x1", "3,1 2x2", "3,3 2x1"],
      [
        { x: 3, y: 1, w: 2, h: 2, text: "boots" },
        { x: 4, y: 2, w: 2, h: 2, text: "gloves" },
      ],
      ["3,0 2x2", "3,2 2x2"],
    ],
    [
      "an item whose art is at the end beside an empty cell",
      [
        {
          ...{ x: 3, y: 1, w: 1, h: 2 },
          background: "blue",
          art: [[0.2, 0.06, 0.8, 0.3]],
        },
      ],
      [],
      ["3,1 1x2"],
      [{ x: 3, y: 1, w: 1, h: 2, text: "flask" }],
      ["3,1 1x2"],
    ],
    [
      "a frame around more than the item",
      [],
      [{ x: 3, y: 0, w: 2, h: 2 }],
      ["3,0 2x2"],
      [{ x: 3, y: 0, w: 1, h: 2, text: "flask" }],
      ["3,0 1x2"],
    ],
    [
      "a frame around a part of the item",
      [small(4, 0)],
      [single(3, 0)],
      ["3,0 1x1", "4,0 1x1"],
      [{ x: 4, y: 0, w: 2, h: 1, text: "belt" }],
      ["3,0 2x1"],
    ],
    [
      "an item that does not show, in the last corner",
      [],
      [],
      [],
      [{ x: 6, y: 9, w: 1, h: 4, text: "quarterstaff" }],
      ["6,6 1x4"],
    ],
    [
      "a hidden item beside visible neighbors, without breaking them",
      [wide(0, 2), wide(2, 2), { ...wide(3, 2), x: 5 }],
      [],
      ["3,0 2x2", "3,2 2x2", "5,3 2x2"],
      [{ x: 5, y: 1, w: 2, h: 3, text: "armour" }],
      ["3,0 2x2", "3,2 2x2", "5,0 2x3", "5,3 2x2"],
    ],
    [
      "a hidden item beside two small ones",
      [small(4, 0), small(4, 1)],
      [],
      ["4,0 1x1", "4,1 1x1"],
      [{ x: 5, y: 0, w: 2, h: 2, text: "boots" }],
      ["4,0 1x1", "4,1 1x1", "5,0 2x2"],
    ],
    [
      "a hidden item beside one with its art at that side",
      [
        {
          ...{ x: 4, y: 0, w: 1, h: 2 },
          background: "blue",
          art: [[0.75, 0.2, 0.97, 1.8]],
        },
      ],
      [],
      ["4,0 1x2"],
      [{ x: 5, y: 0, w: 2, h: 2, text: "boots" }],
      ["4,0 1x2", "5,0 2x2"],
    ],
    [
      "an item beside a frame, which no other item takes",
      [{ ...wide(1, 1), art: [[0.2, 0.3, 1.8, 0.7]] }, dark(5, 0)],
      [single(5, 1)],
      ["3,1 2x1", "5,0 1x1", "5,1 1x1"],
      [{ x: 4, y: 1, w: 2, h: 1, text: "belt" }],
      ["3,1 2x1", "5,0 1x1", "5,1 1x1"],
    ],
    [
      "two hidden items clicked together without overlapping",
      [wide(0, 2), wide(2, 2), wide(4, 2)],
      [],
      ["3,0 2x2", "3,2 2x2", "3,4 2x2"],
      [
        { x: 5, y: 0, w: 2, h: 4, text: "bow" },
        { x: 5, y: 4, w: 2, h: 2, text: "boots" },
      ],
      ["3,0 2x2", "3,2 2x2", "3,4 2x2", "5,0 2x4", "5,4 2x2"],
    ],
  ])(
    "gives a clicked item its own size: %s",
    (_, items, deferred, before, clicked, after) => {
      const draw = (image: PixelImage, grid: Grid) =>
        drawDeferred(drawItems(image, grid, items), grid, deferred);
      expect(findDrawn(draw, false)).toEqual(before);
      expect(findDrawn(draw, false, 0, clicked)).toEqual(after);
    },
  );

  it("needs only one ornament, since art can cover the other", () => {
    const { image, grid } = realRitualShield();
    const costOfShield = (shown: PixelImage) => {
      const { columns, rows } = RITUAL_SIZE;
      const states = classifyCells(shown, grid, columns, rows);
      const costOf = createPlaceCost(shown, grid, states, RITUAL_SIZE);
      return costOf({ x: 2, y: 0, w: 2, h: 3 });
    };
    const without = new Uint8ClampedArray(image.data);
    const [left, top] = [grid.left + 2 * grid.cell, grid.top];
    for (let y = Math.ceil(top + 2); y < top + 0.35 * grid.cell; y++) {
      for (let x = Math.ceil(left + 2); x < left + 0.35 * grid.cell; x++) {
        without.set([4, 4, 42], (y * image.width + x) * 4);
      }
    }

    expect(costOfShield({ ...image, data: without })).toBeGreaterThan(
      costOfShield(image) + 3,
    );
  });

  it("has one place for each item in a small window whose lines have a pale gold", () => {
    const view = { width: 1280, height: 720, dpr: 1 };
    const grid = ritualGrid(view, RITUAL_PLACES[0]);
    const items = Array.from({ length: 100 }, (_, at) => ({
      ...single(Math.floor(at / 10), at % 10),
      art: 0.85,
    }));
    const image = new SyntheticFrame(view.width, view.height)
      .gameWorld(true)
      .stash(grid, 12, items);

    expect(findRitualItems(image, grid).map(show).sort()).toEqual(
      items.map(show).sort(),
    );
  });

  it("has no place for a description over empty cells", () => {
    const text = { x: 3, y: 2, w: 4, h: 4 };
    const found = findDrawn((image, grid) => {
      const data = new Uint8ClampedArray(image.data);
      const from = (cells: number) => Math.round(cells * grid.cell);
      for (let row = from(text.y); row < from(text.y + text.h); row++) {
        for (let x = from(text.x); x < from(text.x + text.w); x++) {
          const at = (Math.round(grid.top) + row) * image.width;
          data.set([90, 90, 90], (at + Math.round(grid.left) + x) * 4);
        }
      }
      return { ...image, data };
    }, false);

    expect(found).toEqual([]);
  });

  it.each(["keyboard", "controller"] as const)(
    "is no stash tab: %s",
    (shown) => {
      const { image, gridOf } = realRitual(shown);
      const crop = gridOf(RITUAL_PLACES[0]);
      const whole = ritualGrid(VIEW, RITUAL_PLACES[0]);
      const tabGrid = (layout: TabLayout) => {
        const grid = stashGrid(VIEW, layout, NONE);
        return {
          ...grid,
          left: grid.left + crop.left - whole.left,
          top: grid.top + crop.top - whole.top,
        };
      };

      expect(readGridLayout(image, tabGrid)).toBeNull();
    },
  );

  it("is not found in a stash tab", () => {
    for (const controller of [false, true]) {
      const tab = { quad: false, folder: true, controller };
      const { image, gridOf } = realTab(tab);
      const crop = gridOf(tab);
      const whole = stashGrid({ ...VIEW, height: 1125 }, tab, NONE);
      const place = readGridPlace(
        image,
        RITUAL_PLACES,
        (at) => {
          const grid = ritualGrid({ ...VIEW, height: 1125 }, at);
          return {
            ...grid,
            left: grid.left + crop.left - whole.left,
            top: grid.top + crop.top - whole.top,
          };
        },
        RITUAL_SIZE,
      );
      expect(place).toBeNull();
    }
  });

  // At these sizes, many lines of the tab are near those of the window, and the game can draw them a pixel off
  it.each([
    [1680, 1050],
    [2560, 1080],
  ])(
    "is not found in an empty quad tab of the controller layout at %d x %d",
    (width, height) => {
      const view = { width, height, dpr: 1 };
      const tab = { quad: true, folder: true, controller: true };
      const grid = stashGrid(view, tab, NONE);

      for (const right of [-1, 0, 1]) {
        for (const down of [-1, 0, 1]) {
          const moved = {
            ...grid,
            left: grid.left + right,
            top: grid.top + down,
          };
          const image = new SyntheticFrame(1300, height)
            .gameWorld(true)
            .stash(moved, QUAD_SIDE, []);
          const place = readGridPlace(
            image,
            RITUAL_PLACES,
            (at) => ritualGrid(view, at),
            RITUAL_SIZE,
          );
          expect(place, `moved by ${right}, ${down}`).toBeNull();
        }
      }
    },
    DRAWING_MS,
  );

  it("is at the same place from the left and from the middle only on a 16:9 screen", () => {
    const [fromMiddle, , fromLeft] = RITUAL_PLACES;
    const leftOn = (width: number, place: typeof fromMiddle) =>
      ritualGrid({ width, height: 1080, dpr: 1 }, place).left;

    expect(leftOn(1920, fromMiddle)).toBeCloseTo(leftOn(1920, fromLeft));
    expect(leftOn(2560, fromMiddle)).toBeCloseTo(leftOn(2560, fromLeft) + 320);
  });
});
