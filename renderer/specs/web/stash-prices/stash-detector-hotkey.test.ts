import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  createStashDetector,
  FRAME_MS,
} from "@/web/stash-prices/stash-detector";
import {
  type GridCorrection,
  stashGrid,
  type Viewport,
} from "@/web/stash-prices/stash-grid";
import { FRAMES_TO_LEARN } from "@/web/stash-prices/tab-memory";
import type { StashListing } from "@/web/stash-prices/stash-listings";
import { FakeScreen, placed } from "./fake-capture";
import {
  NORMAL_TAB,
  type SyntheticItem,
  SyntheticFrame,
} from "./synthetic-stash";

const VIEW: Viewport = { width: 1280, height: 720, dpr: 1 };
const NONE: GridCorrection = { unit: "px", left: 0, top: 0, cell: 0 };

// The items of the tab when the trade site was read, 35 cells
const READ: SyntheticItem[] = [
  { x: 0, y: 0, w: 2, h: 4 },
  { x: 2, y: 0, w: 2, h: 3 },
  { x: 4, y: 0, w: 2, h: 3 },
  { x: 6, y: 0, w: 2, h: 2 },
  { x: 0, y: 4, w: 2, h: 4 },
  { x: 8, y: 0, w: 1, h: 1 },
  { x: 9, y: 0, w: 1, h: 1, unusable: true },
  { x: 10, y: 0, w: 1, h: 1 },
];
const ONE_TAKEN = READ.slice(1);
const TWO_TAKEN = READ.slice(1).filter((item) => item.y !== 4);
const OTHER_TAB: SyntheticItem[] = [
  { x: 5, y: 5, w: 2, h: 4 },
  { x: 8, y: 6, w: 2, h: 3 },
  { x: 2, y: 9, w: 2, h: 2 },
];

function tab(items: SyntheticItem[], seed = 1) {
  return new SyntheticFrame(1280, 720, seed)
    .gameWorld()
    .stash(stashGrid(VIEW, NORMAL_TAB, NONE), 12, items);
}

describe("the hotkey and the tab's changes after the last read", () => {
  let scene: SyntheticFrame;
  let screen: FakeScreen;
  let listings: StashListing[];
  let awayFromStash: boolean;
  let changes: number;
  let tabName: string;
  let detector: ReturnType<typeof createStashDetector>;

  beforeAll(() => {
    scene = new SyntheticFrame(1280, 720, 2).gameWorld();
  });

  /** Shows a frame for `count` reads of the capture. */
  async function show(frame: SyntheticFrame, count = 2) {
    screen.frame = frame;
    await vi.advanceTimersByTimeAsync(count * FRAME_MS);
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    screen = new FakeScreen();
    listings = READ.map(placed);
    awayFromStash = false;
    changes = 0;
    tabName = "kalandra";
    detector = createStashDetector({
      settings: () => ({
        enabled: true,
        capture: true,
        tabName,
        quadTab: false,
        alignmentView: false,
        correction: NONE,
      }),
      listings: () => listings,
      platform: () => null,
      awayFromStash: () => awayFromStash,
      gameActive: () => true,
      viewport: () => VIEW,
      openCapture: screen.openCapture,
      tabChanged: () => changes++,
      log: () => {},
    });
    detector.update();
    await show(scene);
  });

  afterEach(() => {
    detector.stop();
    vi.useRealTimers();
  });

  it("closes a tab that the hotkey opened once the stash closes, and then sees it again without the hotkey", async () => {
    await show(tab(TWO_TAKEN));
    expect(detector.state.open).toBe(false);

    detector.toggle();
    await show(tab(TWO_TAKEN));
    expect(detector.state.open).toBe(true);
    await show(scene);
    expect(detector.state.open).toBe(false);

    await show(tab(TWO_TAKEN, 3));
    expect(detector.state).toMatchObject({ open: true, source: "capture" });
  });

  it("closes the tab when the stash closes right after the hotkey opened it", async () => {
    detector.toggle();
    await show(tab(READ), 1);
    await show(scene);

    expect(detector.state.open).toBe(false);
  });

  it("keeps the tab open while the user takes items out and puts items in, and sees it again after", async () => {
    await show(tab(READ));
    await show(tab(ONE_TAKEN));
    expect(detector.state.open).toBe(true);
    await show(tab(TWO_TAKEN));
    expect(detector.state.open).toBe(true);
    const more = [...TWO_TAKEN, { x: 0, y: 8, w: 2, h: 4 }];
    await show(tab(more));
    expect(detector.state.open).toBe(true);

    await show(scene);
    expect(detector.state.open).toBe(false);
    await show(tab(more, 4));
    expect(detector.state.open).toBe(true);
  });

  it("closes for another tab and for an empty one", async () => {
    for (const items of [OTHER_TAB, []]) {
      await show(tab(READ));
      expect(detector.state.open).toBe(true);
      await show(tab(items));
      expect(detector.state.open).toBe(false);
    }
  });

  it("closes a tab with one item for an empty tab, although most cells are the same", async () => {
    listings = READ.slice(0, 1).map(placed);
    detector.update();
    await show(tab(READ.slice(0, 1)));
    expect(detector.state.open).toBe(true);

    await show(tab([]));
    expect(detector.state.open).toBe(false);
  });

  it("does not learn the game scene, and learns nothing later than 2 seconds after the hotkey", async () => {
    detector.toggle();
    await show(scene, FRAMES_TO_LEARN);
    expect(detector.state).toMatchObject({ open: true, source: "hotkey" });

    await show(tab(OTHER_TAB));
    expect(detector.state.source).toBe("hotkey");
    detector.toggle();
    await show(tab(OTHER_TAB));
    expect(detector.state.open).toBe(false);
  });

  it("forgets a tab it learned when the hotkey hides it, and when the listings go", async () => {
    detector.toggle();
    await show(tab(OTHER_TAB));
    expect(detector.state.source).toBe("capture");
    detector.toggle();
    await show(scene);
    await show(tab(OTHER_TAB));
    expect(detector.state.open).toBe(false);

    detector.toggle();
    await show(tab(OTHER_TAB));
    listings = [];
    detector.update();
    listings = READ.map(placed);
    detector.update();
    await show(tab(OTHER_TAB));
    expect(detector.state.open).toBe(false);
  });

  it("closes a tab the hotkey opened when the player enters an area without a stash, and can open it there", async () => {
    detector.toggle();
    awayFromStash = true;
    detector.update();
    expect(detector.state).toMatchObject({ open: false, capture: "no-stash" });

    detector.toggle();
    detector.update();
    expect(detector.state).toMatchObject({ open: true, source: "hotkey" });
  });

  it("reports a tab that closes with other items than the listings, once until its items change again", async () => {
    const visit = async (items: SyntheticItem[]) => {
      await show(tab(items), 5);
      await show(scene);
    };
    await visit(READ);
    expect(changes).toBe(0);

    await show(tab(READ));
    await visit(ONE_TAKEN);
    expect(changes).toBe(1);
    await visit(ONE_TAKEN);
    expect(changes).toBe(1);

    await show(tab(ONE_TAKEN));
    await visit(TWO_TAKEN);
    expect(changes).toBe(2);

    listings = TWO_TAKEN.map(placed);
    await visit(TWO_TAKEN);
    expect(changes).toBe(2);
  });

  it("takes no item for removed when a frame shows the stash half closed", async () => {
    const changed = [...ONE_TAKEN, { x: 0, y: 8, w: 1, h: 1 }];
    await show(tab(READ), 5);
    await show(tab(changed), 5);
    await show(tab(changed.slice(1)), 1);
    await show(tab(changed.slice(2)), 1);
    await show(scene);
    expect(changes).toBe(1);

    listings = changed.map(placed);
    await show(tab(changed), 5);
    await show(tab(changed.slice(1)), 1);
    await show(scene);
    expect(changes).toBe(1);
  });

  it("sees a changed tab again after its last frames showed the stash half closed", async () => {
    const added = [0, 2, 4, 6].map((x) => ({ x, y: 8, w: 2, h: 4 }));
    const full = [...TWO_TAKEN, ...added];
    detector.toggle();
    await show(tab(full), 5);
    await show(tab([...TWO_TAKEN, ...added.slice(1)]), 1);
    await show(tab([...TWO_TAKEN, ...added.slice(2)]), 1);
    await show(scene);
    expect(detector.state.open).toBe(false);

    await show(tab(full));
    expect(detector.state.open).toBe(true);
  });

  it("learns the tab with the hotkey before the trade site lists it, and keeps it open once it does", async () => {
    listings = [];
    detector.update();
    await show(tab(READ));
    expect(detector.state).toMatchObject({ open: false, capture: "no-items" });

    detector.toggle();
    await show(tab(READ));
    expect(detector.state).toMatchObject({ open: true, source: "capture" });
    await show(scene);
    expect(detector.state.open).toBe(false);
    await show(tab(READ));
    expect(detector.state.open).toBe(true);

    listings = READ.slice(0, 2).map(placed);
    detector.update();
    await show(tab(READ));
    expect(detector.state).toMatchObject({ open: true, source: "capture" });
    await show(scene);
    expect(detector.state.open).toBe(false);
  });

  it("stops the capture without listings once the hotkey taught it nothing, or the tab name changes", async () => {
    listings = [];
    detector.update();
    detector.toggle();
    await show(scene, FRAMES_TO_LEARN + 1);
    expect(detector.state).toMatchObject({ open: true, capture: "no-items" });
    detector.toggle();

    detector.toggle();
    await show(tab(READ));
    expect(detector.state).toMatchObject({ open: true, capture: "running" });
    tabName = "other";
    detector.update();
    expect(detector.state).toMatchObject({ open: false, capture: "no-items" });
  });

  it("closes the tab when the capture ends", async () => {
    await show(tab(READ));
    screen.ended = true;
    await show(tab(READ), 1);

    expect(detector.state).toMatchObject({ open: false, capture: "failed" });
  });
});
