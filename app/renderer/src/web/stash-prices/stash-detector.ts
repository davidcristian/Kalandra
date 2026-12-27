import { shallowReactive } from "vue";
import type { GameFrame } from "@/web/screen-reading/game-frame";
import { leftBlackBar } from "./black-bar";
import { readGridLayout, readGridPlace } from "./grid-lines";
import {
  RITUAL_PLACES,
  RITUAL_SIZE,
  ritualGrid,
  type RitualPlace,
} from "./ritual-grid";
import {
  frameMapping,
  type Grid,
  type GridCorrection,
  gridInFrame,
  type GridSize,
  needsQuad,
  sampleArea,
  scaleGrid,
  stashGrid,
  type TabLayout,
  tabSize,
  type Viewport,
} from "./stash-grid";
import { findItems, type ItemPlace } from "./picture-items";
import { findRitualItems } from "./ritual-items";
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
  /** Whether the tab is in a folder, as the last frame with a grid shows it, else the setting. */
  folder: boolean;
  /** Whether the game shows its controller layout, as the last frame with a grid shows it, else the setting. */
  controller: boolean;
  /** The grid of the tab, or of the Favours window of a Ritual, in CSS pixels of the overlay. */
  grid: Grid;
  /** Whether the grid is that of a Ritual. Its items come from the picture, also when those of a tab do not. */
  ritual: boolean;
  /** Why the open tab is not the one whose items have a listing, so that they come from the picture, or null. */
  mismatch: TabMismatch | null;
  /** The number of its cells. */
  size: GridSize;
  /** The items that the last picture showed, while the picture gives them. */
  items: readonly ItemPlace[];
}

export interface DetectorSettings {
  enabled: boolean;
  tabName: string;
  /** Whether the user says that the tab is a quad one. */
  quadTab: boolean;
  /** Where the user says that it is, which counts until a frame shows a grid. */
  folderTab: boolean;
  controllerLayout: boolean;
  gridCorrection: GridCorrection;
}

/** Why a stash tab is not the listed one: it does not hold the listed items, or no item is listed. */
export type TabMismatch = "other-tab" | "no-items";

/** What a picture of the game showed: the tab, no stash grid, or another tab. */
export type TabSeen = "tab" | "no-grid" | TabMismatch;

export interface DetectorSources {
  settings: () => DetectorSettings;
  listings: () => readonly StashListing[];
  /** Whether the account has more listings than were read, so the tab can hold items that are not in `listings`. */
  hasUnread: () => boolean;
  viewport: () => Viewport;
  /** Whether the items come from the picture, so that any tab counts and the listings do not. */
  usesPicture: () => boolean;
  /** Whether the user wants the prices of a Ritual. */
  ritualOn: () => boolean;
}

/** Creates the state of the marks over the stash, which the hotkey shows and hides, and places them on the tab's grid. */
export function createStashDetector(sources: DetectorSources) {
  const state = shallowReactive<DetectorState>({
    open: false,
    quad: false,
    folder: true,
    controller: false,
    grid: { left: 0, top: 0, cell: 0 },
    ritual: false,
    mismatch: null,
    size: tabSize(false),
    items: [],
  });
  // Where the last picture showed the window of a Ritual, or null when it showed none
  let ritual: RitualPlace | null = null;
  let lastQuad: boolean | null = null;
  let lastPlace: Omit<TabLayout, "quad"> | null = null;
  // The black bar on the left of the game's picture, for the window size it was found at
  let blackBar = 0;
  let barView = "";
  let tabName = "";
  let quadTab = false;

  function place({ quad, folder, controller }: TabLayout) {
    lastQuad = quad;
    lastPlace = { folder, controller };
    update();
  }

  function placeRitual(found: RitualPlace | null) {
    ritual = found;
    state.ritual = found !== null;
    state.mismatch = null;
    update();
  }

  /** Shows the items of a Ritual when the frame has its window, and returns whether it has. */
  function showRitual(frame: GameFrame): boolean {
    const view = sources.viewport();
    const mapping = frameMapping(frame.size, view);
    const inFrame = (place: RitualPlace) =>
      gridInFrame(ritualGrid(view, place), mapping);
    const { left, top, cell } = inFrame(RITUAL_PLACES[0]);
    const lowest = inFrame(RITUAL_PLACES[1]);
    const area = sampleArea(frame.size, {
      left: Math.max(left, inFrame(RITUAL_PLACES[2]).left),
      top: Math.max(top, lowest.top),
      cell,
    });
    const gridOf = (place: RitualPlace) =>
      scaleGrid(inFrame(place), area.scale);
    const image = frame.read(area);
    const found = readGridPlace(image, RITUAL_PLACES, gridOf, RITUAL_SIZE);
    if (found === null) return false;
    state.items = findRitualItems(image, gridOf(found));
    placeRitual(found);
    state.open = true;
    return true;
  }

  /** Looks for the tab where the last one was, and then beside the black bar that the frame shows. */
  function lookBesideBar(frame: GameFrame): TabSeen {
    const seen = look(frame);
    if (seen !== "no-grid") return seen;
    const lastBar = blackBar;
    blackBar = leftBlackBar(
      frame,
      frameMapping(frame.size, sources.viewport()),
    );
    if (blackBar === lastBar) return seen;
    const seenBeside = look(frame);
    if (seenBeside === "no-grid") blackBar = lastBar;
    return seenBeside;
  }

  /** Compares the stash grid in a frame with the listings, and places the grid there. */
  function look(frame: GameFrame): TabSeen {
    const view = sources.viewport();
    const { gridCorrection } = sources.settings();
    const mapping = frameMapping(frame.size, view);
    const inFrame = (layout: TabLayout) =>
      gridInFrame(stashGrid(view, layout, gridCorrection, blackBar), mapping);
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
    const takeItems = (layout: TabLayout, mismatch: TabMismatch | null) => {
      state.mismatch = mismatch;
      place(layout);
      state.items = findItems(image, gridOf(layout), tabSize(layout.quad));
      return mismatch ?? "tab";
    };
    if (sources.usesPicture())
      return shown ? takeItems(shown, null) : "no-grid";
    if (countItemCells(listings) === 0) {
      return shown ? takeItems(shown, "no-items") : "no-grid";
    }
    const best = bestReading(readLayouts(image, gridOf, listings, shown));
    // Each cell of an unread item looks like a difference, so then only the cells of the listings count
    const isTab =
      best.seen ||
      (shown !== null && sources.hasUnread() && best.items >= MIN_AGREEMENT);
    if (isTab) {
      place(best);
      return "tab";
    }
    return shown ? takeItems(shown, "other-tab") : "no-grid";
  }

  /** Places the grid for the current settings, listings and window size, and hides the marks when the feature is off. */
  function update() {
    const settings = sources.settings();
    if (settings.tabName !== tabName || settings.quadTab !== quadTab) {
      lastQuad = null;
    }
    ({ tabName, quadTab } = settings);
    const { width, height, dpr } = sources.viewport();
    const viewText = `${width} x ${height} at ${dpr}`;
    if (viewText !== barView) blackBar = 0;
    barView = viewText;
    // A quad tab stays one after the user takes out the items that show it
    if (!state.mismatch && needsQuad(sources.listings())) lastQuad = true;
    if (!(ritual ? sources.ritualOn() : settings.enabled)) state.open = false;
    state.quad = lastQuad ?? quadTab;
    state.folder = lastPlace?.folder ?? settings.folderTab;
    state.controller = lastPlace?.controller ?? settings.controllerLayout;
    state.size = ritual ? RITUAL_SIZE : tabSize(state.quad);
    state.grid = ritual
      ? ritualGrid(sources.viewport(), ritual)
      : stashGrid(sources.viewport(), state, settings.gridCorrection, blackBar);
  }

  /** Shows the marks when the frame shows a tab, or where the last one was without a frame, and returns what it saw. */
  function show(frame: GameFrame | null): TabSeen {
    placeRitual(null);
    const seen = frame ? lookBesideBar(frame) : "tab";
    if (seen !== "no-grid") {
      state.open = true;
      update();
    }
    return seen;
  }

  function hide() {
    state.open = false;
    if (ritual || state.mismatch) placeRitual(null);
  }

  return { state, update, show, showRitual, hide };
}
