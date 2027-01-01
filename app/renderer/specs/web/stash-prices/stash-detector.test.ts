import { beforeEach, describe, expect, it } from "vitest";
import { looksLike } from "@/web/stash-prices/item-look";
import { createStashDetector } from "@/web/stash-prices/stash-detector";
import {
  type GridCorrection,
  stashGrid,
  type TabLayout,
  type Viewport,
} from "@/web/stash-prices/stash-grid";
import { RITUAL_PLACES, ritualGrid } from "@/web/stash-prices/ritual-grid";
import { fakeFrame } from "./fake-capture";
import {
  LAYOUTS,
  NORMAL_TAB,
  QUAD_TAB,
  type SyntheticItem,
  SyntheticFrame,
} from "./synthetic-stash";

const NONE: GridCorrection = { unit: "px", left: 0, top: 0, cell: 0 };
const ITEMS: SyntheticItem[] = [
  { x: 0, y: 0, w: 2, h: 3 },
  { x: 2, y: 0, w: 1, h: 4 },
];

let view: Viewport;
let correction: GridCorrection;
let stashOn: boolean;
let ritualOn: boolean;
let detector: ReturnType<typeof createStashDetector>;

/** Returns a picture of the game at the size of `view`, with a tab of the layout open. */
function tab(layout: TabLayout, correction = NONE, items = ITEMS) {
  const { width, height, dpr } = view;
  const pixels = { width: width * dpr, height: height * dpr, dpr: 1 };
  return fakeFrame(
    new SyntheticFrame(pixels.width, pixels.height)
      .gameWorld()
      .stash(
        stashGrid(pixels, layout, correction),
        layout.quad ? 24 : 12,
        items,
      ),
  );
}

beforeEach(() => {
  view = { width: 1280, height: 720, dpr: 1 };
  correction = NONE;
  stashOn = true;
  ritualOn = true;
  detector = createStashDetector({
    correction: () => correction,
    viewport: () => view,
    stashOn: () => stashOn,
    ritualOn: () => ritualOn,
  });
  detector.update();
});

describe("createStashDetector", () => {
  it("takes the items of a tab from the picture", () => {
    expect(detector.show(tab(LAYOUTS[0]))).toBe(true);

    expect(detector.state).toMatchObject({ open: true, ...LAYOUTS[0] });
    const byPlace = (items: typeof ITEMS) =>
      items.map(({ x, y, w, h }) => `${x},${y} ${w}x${h}`).sort();
    expect(byPlace([...detector.state.items])).toEqual(byPlace(ITEMS));
  });

  it("gives each item of a tab its look, the same one in the next picture of the tab", () => {
    const colored = ITEMS.map((item) => ({
      ...item,
      color: [190, 60, 40] as const,
    }));
    detector.show(tab(QUAD_TAB, NONE, colored));
    const before = detector.state.items;
    expect(before.map(({ look }) => look?.length)).toEqual([27, 27]);
    detector.show(tab(QUAD_TAB, NONE, colored));
    expect(
      detector.state.items.map((item, at) => looksLike(item, before[at])),
    ).toEqual([true, true]);
  });

  it.each(RITUAL_PLACES)(
    "takes the items of a Ritual from the picture, and a later tab is a tab again: %o",
    (place) => {
      stashOn = false;
      view = { width: 1720, height: 720, dpr: 1 };
      const { width, height } = view;
      const ritual = new SyntheticFrame(width, height)
        .gameWorld()
        // The two rows under the window's own are no items of it
        .stash(ritualGrid(view, place), 12, [
          ...ITEMS,
          { x: 5, y: 10, w: 1, h: 1 },
        ]);
      expect(detector.showRitual(fakeFrame(ritual))).toBe(true);
      expect(detector.state).toMatchObject({
        open: true,
        ritual: true,
        size: { columns: 12, rows: 10 },
      });
      expect(detector.state.grid).toEqual(ritualGrid(view, place));
      expect(detector.state.items).toHaveLength(2);

      detector.update();
      expect(detector.state.open).toBe(true);
      ritualOn = false;
      detector.update();
      expect(detector.state.open).toBe(false);
      stashOn = true;
      expect(detector.showRitual(tab(QUAD_TAB))).toBe(false);
      expect(detector.show(tab(QUAD_TAB))).toBe(true);
      expect(detector.state).toMatchObject({
        ritual: false,
        size: { columns: 24, rows: 24 },
      });
      expect(detector.state.grid).toEqual(stashGrid(view, QUAD_TAB, NONE));
    },
  );

  it.each<[string, () => void]>([
    ["they hide", () => detector.hide()],
    [
      "the Ritual prices turn off",
      () => {
        ritualOn = false;
        detector.update();
      },
    ],
    ["a picture shows a tab", () => detector.show(tab(NORMAL_TAB))],
  ])("keeps the picture of a Ritual only until %s", (_, end) => {
    const image = new SyntheticFrame(view.width, view.height)
      .gameWorld()
      .stash(ritualGrid(view, RITUAL_PLACES[0]), 12, [
        { x: 0, y: 0, w: 2, h: 3 },
      ]);
    const clicked = { x: 0, y: 0, w: 1, h: 1, text: "a ring" };
    detector.showRitual(fakeFrame(image));
    detector.correctRitual([clicked]);
    expect(detector.state.items).toContainEqual({ x: 0, y: 0, w: 1, h: 1 });

    end();
    const { items } = detector.state;
    detector.correctRitual([{ ...clicked, w: 2, h: 2 }]);
    expect(detector.state.items).toBe(items);
  });

  it("places the grid of a normal tab until a picture shows another one, and keeps that one", () => {
    const placeOf = () => {
      const { quad, folder, controller, grid } = detector.state;
      return [{ quad, folder, controller }, grid];
    };
    const first = { quad: false, folder: false, controller: false };
    expect(placeOf()).toEqual([first, stashGrid(view, first, NONE)]);

    const [shown] = LAYOUTS;
    detector.show(tab(shown));
    detector.hide();
    detector.update();
    expect(placeOf()).toEqual([shown, stashGrid(view, shown, NONE)]);
  });

  it.each(LAYOUTS)(
    "places the marks on the grid that the picture shows: %o",
    (layout) => {
      expect(detector.show(tab(layout))).toBe(true);

      expect(detector.state).toMatchObject({ open: true, ...layout });
      expect(detector.state.grid).toEqual(stashGrid(view, layout, NONE));
    },
  );

  it("reads a game window at 150% display scaling", () => {
    view = { width: 1280, height: 720, dpr: 1.5 };
    detector.update();

    expect(detector.show(tab({ ...QUAD_TAB, folder: false }))).toBe(true);
    expect(detector.state).toMatchObject({ quad: true, folder: false });
  });

  it("shows no marks when the picture has no stash grid", () => {
    const game = new SyntheticFrame(1280, 720).gameWorld();

    expect(detector.show(fakeFrame(game))).toBe(false);
    expect(detector.state).toMatchObject({ open: false, items: [] });
  });

  it("takes the items of each tab that a picture shows", () => {
    const other = [{ x: 6, y: 6, w: 2, h: 3 }];
    detector.show(tab(NORMAL_TAB));
    detector.hide();
    expect(detector.state.open).toBe(false);

    expect(detector.show(tab(QUAD_TAB, NONE, other))).toBe(true);
    expect(detector.state).toMatchObject({
      open: true,
      quad: true,
      items: other,
    });
  });

  it("reads the grid where the correction puts it", () => {
    correction = { unit: "px", left: 12, top: -9, cell: 0 };

    expect(detector.show(tab(NORMAL_TAB))).toBe(false);
    expect(detector.show(tab(NORMAL_TAB, correction))).toBe(true);
  });

  describe("with black bars beside the game's picture", () => {
    // The bar of a window of 3840 by 1080
    const BAR = 624;

    /** Returns a picture of a 32:9 window whose game picture starts after the bar. */
    function besideBar(layout: TabLayout) {
      const { width, height } = view;
      const grid = stashGrid(view, layout, NONE);
      const image = new SyntheticFrame(width, height)
        .gameWorld()
        .stash(grid, layout.quad ? 24 : 12, ITEMS);
      return fakeFrame(addBars(image));
    }

    /** Blackens the bars of a picture. */
    function addBars(image: SyntheticFrame) {
      const { width } = view;
      for (let at = 0; at < image.data.length; at += 4) {
        const x = (at / 4) % width;
        // A window capture gives a black that is not always exactly 0
        if (x < BAR || x >= width - BAR) image.data.fill(3, at, at + 3);
      }
      return image;
    }

    it("finds the tab with an overlay in the bar", () => {
      const { width, height } = view;
      const image = addBars(
        new SyntheticFrame(width, height)
          .gameWorld()
          .stash(stashGrid(view, NORMAL_TAB, NONE), 12, ITEMS),
      );
      for (let y = 350; y < 370; y++) {
        image.data.fill(255, y * width * 4, (y * width + BAR / 2) * 4);
      }

      expect(detector.show(fakeFrame(image))).toBe(true);
    });

    it.each(RITUAL_PLACES)("finds a Ritual beside the bar: %o", (place) => {
      const { width, height } = view;
      const grid = ritualGrid(view, place);
      const image = new SyntheticFrame(width, height)
        .gameWorld()
        .stash(grid, 12, ITEMS);

      expect(detector.showRitual(fakeFrame(addBars(image)))).toBe(true);
      expect(detector.state.grid).toEqual(grid);
    });

    beforeEach(() => {
      view = { width: 3840, height: 1080, dpr: 1 };
      detector.update();
    });

    it.each(LAYOUTS)("finds the tab beside the bar: %o", (layout) => {
      expect(detector.show(besideBar(layout))).toBe(true);

      expect(detector.state).toMatchObject({ open: true, ...layout });
      const { left } = stashGrid(view, layout, NONE);
      expect(detector.state.grid.left).toBeCloseTo(left);
    });

    it("finds the items of the tab beside the bar", () => {
      expect(detector.show(besideBar(QUAD_TAB))).toBe(true);
      expect(detector.state.items).toHaveLength(ITEMS.length);
    });

    it("places the grid beside the bar at 150% display scaling", () => {
      const pixels = view;
      const frame = besideBar(NORMAL_TAB);
      const { left } = stashGrid(pixels, NORMAL_TAB, NONE);
      view = {
        width: pixels.width / 1.5,
        height: pixels.height / 1.5,
        dpr: 1.5,
      };
      detector.update();

      expect(detector.show(frame)).toBe(true);
      expect(detector.state.grid.left).toBeCloseTo(left / 1.5);
    });

    it("places the grid beside the bar without a picture too", () => {
      const layout = { ...NORMAL_TAB, folder: false };
      const noBar = stashGrid({ ...view, width: 1920 }, layout, NONE);
      detector.showWithoutPicture(false);
      expect(detector.state.grid.left).toBeCloseTo(noBar.left + BAR);

      view = { width: 1920, height: 1080, dpr: 1 };
      detector.update();
      expect(detector.state.grid).toEqual(noBar);
    });

    it("still finds the tab where a user's own correction already moved the grid past the bar", () => {
      correction = { ...NONE, left: BAR };
      expect(detector.show(besideBar(NORMAL_TAB))).toBe(true);
      expect(detector.state.grid).toEqual(
        stashGrid(view, NORMAL_TAB, correction),
      );
    });

    it("keeps the grid for a picture without a tab, or one that is all black", () => {
      detector.show(besideBar(NORMAL_TAB));
      const { grid } = detector.state;
      const { width, height } = view;
      const black = new SyntheticFrame(width, height);
      expect(detector.show(fakeFrame(black))).toBe(false);
      const world = new SyntheticFrame(width, height).gameWorld();
      expect(detector.show(fakeFrame(world))).toBe(false);
      detector.update();
      expect(detector.state.grid).toEqual(grid);
    });
  });

  it("moves the grid with the window, and hides the marks when stash prices turns off", () => {
    detector.show(tab(NORMAL_TAB));
    view = { width: 2560, height: 1440, dpr: 1 };
    detector.update();
    expect(detector.state.grid).toEqual(stashGrid(view, NORMAL_TAB, NONE));
    expect(detector.state.open).toBe(true);

    stashOn = false;
    detector.update();
    expect(detector.state.open).toBe(false);
  });
});
