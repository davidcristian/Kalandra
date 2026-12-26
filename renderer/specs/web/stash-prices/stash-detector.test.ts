import { beforeEach, describe, expect, it } from "vitest";
import {
  createStashDetector,
  type DetectorSettings,
} from "@/web/stash-prices/stash-detector";
import {
  type GridCorrection,
  stashGrid,
  type TabLayout,
  type Viewport,
} from "@/web/stash-prices/stash-grid";
import { RITUAL_PLACES, ritualGrid } from "@/web/stash-prices/ritual-grid";
import type { StashListing } from "@/web/stash-prices/stash-listings";
import { fakeFrame, placed } from "./fake-capture";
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
let settings: DetectorSettings;
let listings: StashListing[];
let hasUnread: boolean;
let usesPicture: boolean;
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
  settings = {
    enabled: true,
    tabName: "kalandra",
    quadTab: false,
    folderTab: true,
    controllerLayout: false,
    gridCorrection: NONE,
  };
  listings = ITEMS.map(placed);
  hasUnread = false;
  usesPicture = false;
  ritualOn = true;
  detector = createStashDetector({
    settings: () => settings,
    listings: () => listings,
    hasUnread: () => hasUnread,
    viewport: () => view,
    usesPicture: () => usesPicture,
    ritualOn: () => ritualOn,
  });
  detector.update();
});

describe("createStashDetector", () => {
  it("takes the items of any tab from the picture, without the listings", () => {
    usesPicture = true;
    listings = [];
    expect(detector.show(tab(LAYOUTS[0]))).toBe("tab");

    expect(detector.state).toMatchObject({ open: true, ...LAYOUTS[0] });
    const byPlace = (items: typeof ITEMS) =>
      items.map(({ x, y, w, h }) => `${x},${y} ${w}x${h}`).sort();
    expect(byPlace([...detector.state.items])).toEqual(byPlace(ITEMS));
  });

  it.each(RITUAL_PLACES)(
    "takes the items of a Ritual from the picture, and a later tab is a tab again: %o",
    (place) => {
      settings.enabled = false;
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
      settings.enabled = true;
      usesPicture = true;
      expect(detector.showRitual(tab(QUAD_TAB))).toBe(false);
      expect(detector.show(tab(QUAD_TAB))).toBe("tab");
      expect(detector.state).toMatchObject({
        ritual: false,
        size: { columns: 24, rows: 24 },
      });
      expect(detector.state.grid).toEqual(stashGrid(view, QUAD_TAB, NONE));
    },
  );

  it("places the grid where the settings say, until a picture shows it", () => {
    const placeOf = () => {
      const { quad, folder, controller, grid } = detector.state;
      return [{ quad, folder, controller }, grid];
    };
    for (const layout of LAYOUTS) {
      settings.quadTab = layout.quad;
      settings.folderTab = layout.folder;
      settings.controllerLayout = layout.controller;
      detector.update();
      expect(placeOf()).toEqual([layout, stashGrid(view, layout, NONE)]);
    }

    const [shown] = LAYOUTS;
    expect(detector.show(tab(shown))).toBe("tab");
    settings.folderTab = !shown.folder;
    settings.controllerLayout = !shown.controller;
    detector.update();
    expect(placeOf()).toEqual([shown, stashGrid(view, shown, NONE)]);
  });

  it("shows no marks for a picture without a stash grid, whose items it does not know", () => {
    usesPicture = true;
    const { width, height } = view;
    const world = new SyntheticFrame(width, height).gameWorld();
    expect(detector.show(fakeFrame(world))).toBe("no-grid");
    expect(detector.state).toMatchObject({ open: false, items: [] });
  });

  it.each(LAYOUTS)(
    "places the marks on the grid that the picture shows: %o",
    (layout) => {
      expect(detector.show(tab(layout))).toBe("tab");

      expect(detector.state).toMatchObject({ open: true, ...layout });
      expect(detector.state.grid).toEqual(stashGrid(view, layout, NONE));
    },
  );

  it("reads a game window at 150% display scaling", () => {
    view = { width: 1280, height: 720, dpr: 1.5 };
    detector.update();

    expect(detector.show(tab({ ...QUAD_TAB, folder: false }))).toBe("tab");
    expect(detector.state).toMatchObject({ quad: true, folder: false });
  });

  it("shows no marks when the picture has no stash grid", () => {
    const game = new SyntheticFrame(1280, 720).gameWorld();

    expect(detector.show(fakeFrame(game))).toBe("no-grid");
    listings = [];
    expect(detector.show(fakeFrame(game))).toBe("no-grid");
    expect(detector.state.open).toBe(false);
  });

  it("takes the items of another tab from the picture, until the listed tab shows", () => {
    const other = [{ x: 6, y: 6, w: 2, h: 3 }];

    expect(detector.show(tab(QUAD_TAB, NONE, other))).toBe("other-tab");
    expect(detector.state).toMatchObject({
      open: true,
      quad: true,
      mismatch: "other-tab",
      items: other,
    });

    detector.hide();
    expect(detector.state).toMatchObject({ open: false, mismatch: null });
    detector.show(tab(QUAD_TAB, NONE, other));
    expect(detector.show(tab(NORMAL_TAB))).toBe("tab");
    expect(detector.state).toMatchObject({ open: true, mismatch: null });
  });

  it("takes the items from the picture before an item of the tab was read", () => {
    listings = [];

    expect(detector.show(tab(QUAD_TAB))).toBe("no-items");
    expect(detector.state).toMatchObject({
      open: true,
      quad: true,
      mismatch: "no-items",
    });
    expect(detector.state.items).toHaveLength(ITEMS.length);
  });

  it("keeps a normal tab normal while the listed items need a quad tab", () => {
    listings = [placed({ x: 20, y: 20, w: 1, h: 1 })];

    expect(detector.show(tab(NORMAL_TAB))).toBe("other-tab");
    detector.update();
    expect(detector.state.quad).toBe(false);
    expect(detector.state.grid).toEqual(stashGrid(view, NORMAL_TAB, NONE));

    detector.hide();
    expect(detector.state.quad).toBe(true);
  });

  it("knows a tab with many unread items only when the account has more listings than were read", () => {
    const unread = Array.from({ length: 20 }, (_, i) => ({
      x: 4 + (i % 5),
      y: 4 + Math.floor(i / 5),
      w: 1,
      h: 1,
    }));
    const full = tab(NORMAL_TAB, NONE, [...ITEMS, ...unread]);
    expect(detector.show(full)).toBe("other-tab");

    hasUnread = true;
    expect(detector.show(tab(NORMAL_TAB, NONE, unread))).toBe("other-tab");
    expect(detector.show(full)).toBe("tab");
    expect(detector.state.open).toBe(true);
  });

  it("reads the grid where the correction puts it", () => {
    settings.gridCorrection = { unit: "px", left: 12, top: -9, cell: 0 };

    expect(detector.show(tab(NORMAL_TAB))).not.toBe("tab");
    expect(detector.show(tab(NORMAL_TAB, settings.gridCorrection))).toBe("tab");
  });

  describe("with black bars beside the game's picture", () => {
    const BAR = 420;

    /** Returns a picture of a 32:9 window whose game picture starts after the bar. */
    function besideBar(layout: TabLayout, bar = BAR, correction = NONE) {
      const { width, height } = view;
      const grid = stashGrid(view, layout, correction, bar);
      const image = new SyntheticFrame(width, height)
        .gameWorld()
        .stash(grid, layout.quad ? 24 : 12, ITEMS);
      for (let at = 0; at < image.data.length; at += 4) {
        const x = (at / 4) % width;
        // A window capture gives a black that is not always exactly 0
        if (x < bar || x >= width - bar) image.data.fill(3, at, at + 3);
      }
      return fakeFrame(image);
    }

    beforeEach(() => {
      view = { width: 2560, height: 720, dpr: 1 };
      detector.update();
    });

    it.each(LAYOUTS)("finds the tab beside the bar: %o", (layout) => {
      expect(detector.show(besideBar(layout))).toBe("tab");

      expect(detector.state).toMatchObject({ open: true, ...layout });
      const { left } = stashGrid(view, layout, NONE, BAR);
      expect(detector.state.grid.left).toBeCloseTo(left);
    });

    it("finds the items of any tab beside the bar without the listings", () => {
      usesPicture = true;
      listings = [];
      expect(detector.show(besideBar(QUAD_TAB))).toBe("tab");
      expect(detector.state.items).toHaveLength(ITEMS.length);
    });

    it("measures the bar in the pixels of the picture at 150% display scaling", () => {
      const pixels = view;
      const frame = besideBar(NORMAL_TAB);
      view = {
        width: pixels.width / 1.5,
        height: pixels.height / 1.5,
        dpr: 1.5,
      };
      detector.update();

      expect(detector.show(frame)).toBe("tab");
      const { left } = stashGrid(view, NORMAL_TAB, NONE);
      expect(detector.state.grid.left).toBeCloseTo(left + BAR / 1.5);
    });

    it("keeps the bar without a picture, and forgets it with another window size", () => {
      detector.show(besideBar(NORMAL_TAB));
      detector.hide();
      detector.show(null);
      const { left } = stashGrid(view, NORMAL_TAB, NONE);
      expect(detector.state.grid.left).toBeCloseTo(left + BAR);

      view = { width: 1280, height: 720, dpr: 1 };
      detector.update();
      expect(detector.state.grid).toEqual(stashGrid(view, NORMAL_TAB, NONE));
    });

    it("finds the tab again after the bar is gone from a window of the same size", () => {
      detector.show(besideBar(NORMAL_TAB));
      expect(detector.show(tab(NORMAL_TAB))).toBe("tab");
      expect(detector.state.grid).toEqual(stashGrid(view, NORMAL_TAB, NONE));
    });

    it("still finds the tab where a user's own correction already moved the grid past the bar", () => {
      settings.gridCorrection = { ...NONE, left: BAR };
      expect(detector.show(besideBar(NORMAL_TAB))).toBe("tab");
      expect(detector.state.grid).toEqual(
        stashGrid(view, NORMAL_TAB, settings.gridCorrection),
      );
    });

    it("keeps the grid for a picture without a tab, or one that is all black", () => {
      detector.show(besideBar(NORMAL_TAB));
      const { grid } = detector.state;
      const { width, height } = view;
      const black = new SyntheticFrame(width, height);
      expect(detector.show(fakeFrame(black))).toBe("no-grid");
      const world = new SyntheticFrame(width, height).gameWorld();
      expect(detector.show(fakeFrame(world))).toBe("no-grid");
      detector.update();
      expect(detector.state.grid).toEqual(grid);
    });
  });

  it("shows the marks without a picture where the last one, the setting or the listings place them", () => {
    detector.show(tab({ quad: true, folder: false, controller: true }));
    detector.hide();
    expect(detector.state.open).toBe(false);

    expect(detector.show(null)).toBe("tab");
    expect(detector.state).toMatchObject({
      quad: true,
      folder: false,
      controller: true,
    });

    settings.tabName = "other";
    detector.update();
    expect(detector.state.quad).toBe(false);

    settings.quadTab = true;
    detector.update();
    expect(detector.state.quad).toBe(true);

    settings.quadTab = false;
    listings = [placed({ x: 20, y: 0, w: 1, h: 1 })];
    detector.update();
    expect(detector.state.quad).toBe(true);
    listings = [];
    detector.update();
    expect(detector.state.quad).toBe(true);
  });

  it("moves the grid with the window, and hides the marks when stash prices turns off", () => {
    detector.show(null);
    view = { width: 2560, height: 1440, dpr: 1 };
    detector.update();
    expect(detector.state.grid).toEqual(stashGrid(view, NORMAL_TAB, NONE));
    expect(detector.state.open).toBe(true);

    settings.enabled = false;
    detector.update();
    expect(detector.state.open).toBe(false);
  });
});
