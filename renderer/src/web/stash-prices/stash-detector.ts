import { shallowReactive } from "vue";
import type { GameFrame } from "@/web/screen-reading/game-frame";
import { readGridLayout } from "./grid-lines";
import {
  frameMapping,
  type Grid,
  type GridCorrection,
  gridInFrame,
  needsQuad,
  sampleArea,
  scaleGrid,
  stashGrid,
  type TabLayout,
  type Viewport,
} from "./stash-grid";
import { findItems, type ItemPlace } from "./picture-items";
import type { StashListing } from "./stash-listings";
import {
  bestReading,
  countItemCells,
  MIN_AGREEMENT,
  readLayouts,
} from "./tab-match";

export interface DetectorState {
  /** Whether the marks show, as the hotkey set it. */
  open: boolean;
  /** Whether the grid is a quad tab's: as the last frame with a grid or the listings show it, else the setting. */
  quad: boolean;
  /** Whether the tab is in a folder, as the last frame with a grid shows it; true before one did. */
  folder: boolean;
  /** Whether the game shows its controller layout, as the last frame with a grid shows it; false before one did. */
  controller: boolean;
  /** The tab's grid in CSS pixels of the overlay. */
  grid: Grid;
  /** The items that the last picture showed, while the picture gives them. */
  items: readonly ItemPlace[];
}

export interface DetectorSettings {
  enabled: boolean;
  tabName: string;
  /** Whether the user says that the tab is a quad one. */
  quadTab: boolean;
  gridCorrection: GridCorrection;
}

/** What a picture of the game showed: the tab, no stash grid, or the grid of a tab that does not hold the listed items. */
export type TabSeen = "tab" | "no-grid" | "other-tab" | "no-items";

export interface DetectorSources {
  settings: () => DetectorSettings;
  listings: () => readonly StashListing[];
  /** Whether the account has more listings than were read, so the tab can hold items that are not in `listings`. */
  hasUnread: () => boolean;
  viewport: () => Viewport;
  /** Whether the items come from the picture, so that any tab counts and the listings do not. */
  usesPicture: () => boolean;
}

/** Creates the state of the marks over the stash, which the hotkey shows and hides, and places them on the tab's grid. */
export function createStashDetector(sources: DetectorSources) {
  const state = shallowReactive<DetectorState>({
    open: false,
    quad: false,
    folder: true,
    controller: false,
    grid: { left: 0, top: 0, cell: 0 },
    items: [],
  });
  let lastQuad: boolean | null = null;
  let tabName = "";
  let quadTab = false;

  function place({ quad, folder, controller }: TabLayout) {
    lastQuad = quad;
    state.folder = folder;
    state.controller = controller;
    update();
  }

  /** Compares the stash grid in a frame with the listings, and places the grid there. */
  function look(frame: GameFrame): TabSeen {
    const view = sources.viewport();
    const { gridCorrection } = sources.settings();
    const mapping = frameMapping(frame.size, view);
    const inFrame = (layout: TabLayout) =>
      gridInFrame(stashGrid(view, layout, gridCorrection), mapping);
    // This grid reaches furthest right and down, so its area holds the others too
    const area = sampleArea(
      frame.size,
      inFrame({ quad: false, folder: true, controller: true }),
    );
    const gridOf = (layout: TabLayout) =>
      scaleGrid(inFrame(layout), area.scale);
    const image = frame.read(area);
    const listings = sources.listings();
    const shown = readGridLayout(image, gridOf);
    if (sources.usesPicture()) {
      if (!shown) return "no-grid";
      place(shown);
      state.items = findItems(image, gridOf(shown), shown.quad);
      return "tab";
    }
    if (countItemCells(listings) === 0) {
      if (shown) place(shown);
      return shown ? "no-items" : "no-grid";
    }
    const best = bestReading(readLayouts(image, gridOf, listings, shown));
    // Each cell of an unread item looks like a difference, so then only the cells of the listings count
    const isTab =
      best.seen ||
      (shown !== null && sources.hasUnread() && best.items >= MIN_AGREEMENT);
    if (isTab || shown) place(isTab ? best : (shown ?? best));
    if (isTab) return "tab";
    return shown ? "other-tab" : "no-grid";
  }

  /** Places the grid for the current settings, listings and window size, and hides the marks when the feature is off. */
  function update() {
    const settings = sources.settings();
    if (settings.tabName !== tabName || settings.quadTab !== quadTab) {
      lastQuad = null;
    }
    ({ tabName, quadTab } = settings);
    // A quad tab stays one after the user takes out the items that show it
    if (needsQuad(sources.listings())) lastQuad = true;
    if (!settings.enabled) state.open = false;
    state.quad = lastQuad ?? quadTab;
    state.grid = stashGrid(sources.viewport(), state, settings.gridCorrection);
  }

  /** Shows the marks when the frame shows the tab, or where the last one was without a frame, and returns what it saw. */
  function show(frame: GameFrame | null): TabSeen {
    const seen = frame ? look(frame) : "tab";
    if (seen === "tab") {
      state.open = true;
      update();
    }
    return seen;
  }

  function hide() {
    state.open = false;
  }

  return { state, update, show, hide };
}
