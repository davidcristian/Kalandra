import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { DetectorSettings } from "@/web/stash-prices/detector-state";
import { highlightView } from "@/web/stash-prices/highlight-marks";
import type { StashListing } from "@/web/stash-prices/stash-listings";
import {
  createStashDetector,
  FRAME_MS,
} from "@/web/stash-prices/stash-detector";
import {
  type GridCorrection,
  stashGrid,
  type TabLayout,
  type Viewport,
} from "@/web/stash-prices/stash-grid";
import { FakeScreen, placed } from "./fake-capture";
import {
  NORMAL_TAB,
  QUAD_TAB,
  type SyntheticItem,
  SyntheticFrame,
} from "./synthetic-stash";

const VIEW: Viewport = { width: 1280, height: 720, dpr: 1 };
const NONE: GridCorrection = { unit: "px", left: 0, top: 0, cell: 0 };

// In the top left quarter of a quad tab, where they also fit a normal tab
const ITEMS: SyntheticItem[] = [
  { x: 0, y: 0, w: 2, h: 3 },
  { x: 2, y: 0, w: 1, h: 4 },
  { x: 3, y: 0, w: 1, h: 1 },
];
const FAR_ITEM: SyntheticItem = { x: 20, y: 0, w: 1, h: 1 };
// With the listings alone these fit both kinds: every item fills whole cells of a normal tab
const EVEN_ITEMS: SyntheticItem[] = [
  { x: 0, y: 0, w: 2, h: 4 },
  { x: 2, y: 0, w: 2, h: 2 },
];
const MANY: SyntheticItem[] = [0, 2, 4, 6, 8].map((x) => ({
  x,
  y: 0,
  w: 2,
  h: 3,
}));
const FEW_LEFT: SyntheticItem[] = [{ x: 0, y: 0, w: 2, h: 3 }];

const LAYOUTS: TabLayout[] = [
  NORMAL_TAB,
  { quad: false, folder: false },
  QUAD_TAB,
  { quad: true, folder: false },
];

function tab(layout: TabLayout, items: SyntheticItem[]) {
  return new SyntheticFrame(1280, 720)
    .gameWorld()
    .stash(stashGrid(VIEW, layout, NONE), layout.quad ? 24 : 12, items);
}

describe("the grid of a quad tab and of a normal one", () => {
  let scene: SyntheticFrame;
  let screen: FakeScreen;
  let settings: DetectorSettings;
  let listings: StashListing[];
  let platform: "not-windows" | null;
  let detector: ReturnType<typeof createStashDetector>;

  beforeAll(() => {
    scene = new SyntheticFrame(1280, 720, 2).gameWorld();
  });

  async function show(frame: SyntheticFrame, count = 2) {
    screen.frame = frame;
    await vi.advanceTimersByTimeAsync(count * FRAME_MS);
  }

  function setListings(items: SyntheticItem[]) {
    listings = items.map(placed);
    detector.update();
  }

  /** Returns the number of cells on a side that the grid alignment view draws. */
  function alignmentSide() {
    const { open, quad, folder, grid } = detector.state;
    return highlightView({
      open,
      quad,
      folder,
      grid,
      listings,
      prices: new Map(),
      counts: {
        listings: 0,
        done: 0,
        priced: 0,
        tooFew: 0,
        cannotRead: 0,
        failed: 0,
      },
      threshold: null,
      toggles: { valuable: true, trash: true },
      alignmentView: true,
    }).cells?.side;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    screen = new FakeScreen();
    screen.frame = scene;
    settings = {
      enabled: true,
      capture: true,
      tabName: "kalandra",
      quadTab: false,
      alignmentView: true,
      correction: NONE,
    };
    listings = [];
    platform = null;
    detector = createStashDetector({
      settings: () => settings,
      listings: () => listings,
      platform: () => platform,
      awayFromStash: () => false,
      gameActive: () => true,
      viewport: () => VIEW,
      openCapture: screen.openCapture,
      tabChanged: () => {},
      log: () => {},
    });
    detector.update();
  });

  afterEach(() => {
    detector.stop();
    vi.useRealTimers();
  });

  it.each(LAYOUTS)(
    "aligns the cells of an empty tab without listings as the picture shows them: %o",
    async (layout) => {
      await show(tab(layout, []), 1);

      expect(detector.state).toMatchObject({ open: false, ...layout });
      expect(alignmentSide()).toBe(layout.quad ? 24 : 12);
      expect(detector.state.grid).toEqual(stashGrid(VIEW, layout, NONE));
    },
  );

  it("aligns the cells as the setting says while no picture shows a grid", async () => {
    platform = "not-windows";
    detector.update();
    expect(alignmentSide()).toBe(12);

    settings.quadTab = true;
    detector.update();
    expect(alignmentSide()).toBe(24);
    expect(detector.state.grid).toEqual(stashGrid(VIEW, QUAD_TAB, NONE));

    platform = null;
    detector.update();
    await show(scene);
    expect(alignmentSide()).toBe(24);
    await show(tab(NORMAL_TAB, []));
    expect(alignmentSide()).toBe(12);

    settings.quadTab = false;
    detector.update();
    settings.quadTab = true;
    detector.update();
    expect(alignmentSide()).toBe(24);
  });

  it("aligns the cells of a quad tab once an item is past the 12th column, without a picture", () => {
    platform = "not-windows";
    setListings([...ITEMS, FAR_ITEM]);

    expect(detector.state.open).toBe(false);
    expect(alignmentSide()).toBe(24);
  });

  it("shows a quad tab by the hotkey without a capture, also after the item that shows it is gone", () => {
    platform = "not-windows";
    setListings([...ITEMS, FAR_ITEM]);
    setListings(ITEMS);
    detector.toggle();
    expect(detector.state).toMatchObject({ open: true, quad: true });

    detector.toggle();
    settings.tabName = "other";
    detector.update();
    detector.toggle();
    expect(detector.state).toMatchObject({ open: true, quad: false });

    settings.quadTab = true;
    detector.update();
    expect(detector.state).toMatchObject({ open: true, quad: true });
    expect(detector.state.grid).toEqual(stashGrid(VIEW, QUAD_TAB, NONE));
  });

  it("sees a quad tab with items only in its top left quarter", async () => {
    settings.alignmentView = false;
    setListings(ITEMS);
    await show(tab(QUAD_TAB, ITEMS));

    expect(detector.state).toMatchObject({ open: true, quad: true });
  });

  it("keeps the grid of the open tab when another tab shows, until it closes", async () => {
    setListings(ITEMS);
    await show(tab(QUAD_TAB, ITEMS));
    await show(tab(NORMAL_TAB, []), 1);
    expect(detector.state).toMatchObject({ open: true, quad: true });

    await show(tab(NORMAL_TAB, []));
    expect(detector.state).toMatchObject({ open: false, quad: false });
  });

  it("follows a move from a quad tab to a normal one and back", async () => {
    for (const layout of [QUAD_TAB, NORMAL_TAB, QUAD_TAB]) {
      setListings(layout.quad ? [...ITEMS, FAR_ITEM] : ITEMS);
      await show(tab(layout, layout.quad ? [...ITEMS, FAR_ITEM] : ITEMS));
      expect(detector.state).toMatchObject({ open: true, ...layout });
      expect(detector.state.grid).toEqual(stashGrid(VIEW, layout, NONE));
      await show(scene);
      expect(detector.state).toMatchObject({ open: false, ...layout });
    }
  });

  it.each(LAYOUTS)(
    "learns the tab with the hotkey without listings, with items of whole normal cells: %o",
    async (layout) => {
      settings.alignmentView = false;
      detector.toggle();
      await show(tab(layout, EVEN_ITEMS));

      expect(detector.state).toMatchObject({
        open: true,
        source: "capture",
        ...layout,
      });
    },
  );

  it.each([
    ["in a folder", { quad: false, folder: true }],
    ["outside one", { quad: false, folder: false }],
  ])(
    "learns a normal tab %s as one after most of its items left",
    async (_place, layout) => {
      setListings(MANY);
      detector.toggle();
      await show(tab(layout, FEW_LEFT));

      expect(detector.state).toMatchObject({
        open: true,
        source: "capture",
        ...layout,
      });
    },
  );
});
