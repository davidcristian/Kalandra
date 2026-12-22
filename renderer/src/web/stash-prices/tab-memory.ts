import type { CellState } from "./cell-classifier";
import { sideOf, type TabLayout } from "./stash-grid";
import type { StashListing } from "./stash-listings";
import {
  bestReading,
  expectedCells,
  type LayoutReading,
  MIN_AGREEMENT,
  showsTab,
} from "./tab-match";

/** The share of an open tab's item cells that must stay filled from one frame to the next: a user takes items out. */
export const MIN_KEPT_ITEMS = 0.5;

/** The frames after `learn()` that can teach the memory a tab: 2 seconds, so it does not learn a later tab. */
export const FRAMES_TO_LEARN = 20;

/** The frames before the last one that can show the stash while it closes, with some of the items gone. */
export const CLOSING_FRAMES = 3;

interface SavedTab {
  layout: TabLayout;
  /** The cells in the last frames that showed the tab, oldest first. */
  frames: CellState[][];
}

/** Compares a frame's cells with the saved ones, without the cells whose saved state is unknown. */
function compareSaved(reading: LayoutReading, saved: CellState[]) {
  const known = saved.flatMap((state, at) =>
    state === "unknown" ? [] : [{ state, now: reading.states[at] }],
  );
  const items = known.filter(({ state }) => state === "filled");
  const same = (cells: typeof known) =>
    cells.length === 0
      ? 0
      : cells.filter(({ state, now }) => state === now).length / cells.length;
  return { itemCells: items.length, items: same(items), cells: same(known) };
}

/**
 * Creates the memory of how the tab looked in the last frame that showed it. The listings are from the last read of
 * the trade site, so after the user moves items the last frame is the newer picture of the tab.
 */
export function createTabMemory() {
  let saved: SavedTab | null = null;
  let framesToLearn = 0;
  let reported = "";

  function save({ quad, folder, states }: LayoutReading) {
    const frames =
      saved?.layout.quad === quad && saved.layout.folder === folder
        ? saved.frames
        : [];
    const before = frames.at(-1) ?? states;
    saved = {
      layout: { quad, folder },
      // Item art or the cursor can hide a cell for a moment, so a cell that is unknown now keeps its last state
      frames: [
        ...frames.slice(-CLOSING_FRAMES),
        states.map((state, at) => (state === "unknown" ? before[at] : state)),
      ],
    };
  }

  /** Returns the reading where the cells are as in the last frame that showed the tab, or null. */
  function matchSaved(readings: readonly LayoutReading[], open: boolean) {
    const tab = saved;
    const reading = readings.find(
      ({ quad, folder }) =>
        quad === tab?.layout.quad && folder === tab.layout.folder,
    );
    if (tab === null || reading === undefined) return null;
    // The last frame can show the stash while it closed, so the one before the closing also counts
    for (const states of [tab.frames[tab.frames.length - 1], tab.frames[0]]) {
      const result = compareSaved(reading, states);
      const seen = showsTab(result, open ? MIN_KEPT_ITEMS : MIN_AGREEMENT);
      if (seen) return { ...reading, ...result, seen };
    }
    return null;
  }

  /** Returns whether most cells of a reading are readable and one holds an item, as in a stash tab. */
  function showsGrid({ states }: LayoutReading): boolean {
    const known = states.filter((state) => state !== "unknown").length;
    const filled = states.filter((state) => state === "filled").length;
    return known >= states.length * MIN_AGREEMENT && filled > 0;
  }

  /** Returns the reading that shows the tab, by the listings, the last frame or the user's word, or else the best one. */
  function match(readings: readonly LayoutReading[], open: boolean) {
    const best = bestReading(readings);
    let found = best.seen ? best : matchSaved(readings, open);
    if (found === null && framesToLearn > 0) {
      framesToLearn -= 1;
      if (showsGrid(best)) {
        saved = null;
        found = { ...best, seen: true };
      }
    }
    if (found === null) return best;
    framesToLearn = 0;
    save(found);
    return found;
  }

  /** Returns whether the tab before it closed differs from the listings, once for each look: items with a price always differ. */
  function changed(listings: readonly StashListing[]): boolean {
    if (saved === null) return false;
    const expected = expectedCells(listings, sideOf(saved.layout.quad));
    const cells = saved.frames[0].flatMap((state, at) =>
      state !== "unknown" && (state === "filled") !== expected[at] ? [at] : [],
    );
    const look = cells.join();
    const isNew = look !== "" && look !== reported;
    reported = look;
    return isNew;
  }

  /** Lets the next frames teach how the tab looks, since the user says that it is open. */
  function learn() {
    framesToLearn = FRAMES_TO_LEARN;
  }

  /** Returns whether a frame can show the tab without listings: the memory has a look of it, or can still learn one. */
  function active(): boolean {
    return saved !== null || framesToLearn > 0;
  }

  function forget() {
    saved = null;
    framesToLearn = 0;
  }

  return { match, changed, learn, active, forget };
}
