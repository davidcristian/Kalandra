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
  sampleArea,
  scaleGrid,
  stashGrid,
  type TabLayout,
  tabSize,
  type Viewport,
} from "./stash-grid";
import { findItems, type ItemPlace } from "./picture-items";
import { findRitualItems } from "./ritual-items";

/** `quad`, `folder` and `controller` are those of the last tab in a picture. */
export interface DetectorState extends TabLayout {
  /** Whether the marks show, as the hotkey set it. */
  open: boolean;
  /** The grid of the tab, or of the Favours window of a Ritual, in CSS pixels of the overlay. */
  grid: Grid;
  /** Whether a button of the marks reads the game window now. */
  reading: boolean;
  /** Whether the grid is that of a Ritual. */
  ritual: boolean;
  /** The number of its cells. */
  size: GridSize;
  /** The items that the last picture showed, none without one. */
  items: readonly ItemPlace[];
}

/** A tab whose items are known without a picture. */
interface KnownTab {
  layout: TabLayout;
  items: readonly ItemPlace[];
}

const NO_TAB: KnownTab = {
  layout: { quad: false, folder: false, controller: false },
  items: [],
};

export interface DetectorSources {
  /** Returns how far the user moved the grid. */
  correction: () => GridCorrection;
  viewport: () => Viewport;
  /** Whether the user wants the prices of a stash tab, and of a Ritual. */
  stashOn: () => boolean;
  ritualOn: () => boolean;
}

/** Creates the state of the marks over the stash, which the hotkey shows and hides, and places them on the tab's grid. */
export function createStashDetector(sources: DetectorSources) {
  const state = shallowReactive<DetectorState>({
    open: false,
    reading: false,
    quad: false,
    folder: false,
    controller: false,
    grid: { left: 0, top: 0, cell: 0 },
    ritual: false,
    size: tabSize(false),
    items: [],
  });
  // Where the last picture showed the window of a Ritual, or null when it showed none
  let ritual: RitualPlace | null = null;
  // The black bar on the left of the game's picture, for the window size it was found at
  let blackBar = 0;
  let barView = "";

  function placeRitual(found: RitualPlace | null) {
    ritual = found;
    state.ritual = found !== null;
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
  function lookBesideBar(frame: GameFrame): boolean {
    if (look(frame)) return true;
    const lastBar = blackBar;
    blackBar = leftBlackBar(
      frame,
      frameMapping(frame.size, sources.viewport()),
    );
    if (blackBar === lastBar) return false;
    if (look(frame)) return true;
    blackBar = lastBar;
    return false;
  }

  /** Takes the layout and the items of the stash tab that a frame shows, and returns whether it shows one. */
  function look(frame: GameFrame): boolean {
    const view = sources.viewport();
    const mapping = frameMapping(frame.size, view);
    const inFrame = (layout: TabLayout) =>
      gridInFrame(
        stashGrid(view, layout, sources.correction(), blackBar),
        mapping,
      );
    // This grid reaches furthest right and down, so its area holds the others too
    const area = sampleArea(
      frame.size,
      inFrame({ quad: false, folder: true, controller: true }),
    );
    const gridOf = (layout: TabLayout) =>
      scaleGrid(inFrame(layout), area.scale);
    const image = frame.read(area);
    const shown = readGridLayout(image, gridOf);
    if (!shown) return false;
    Object.assign(state, shown);
    state.items = findItems(image, gridOf(shown), tabSize(shown.quad));
    return true;
  }

  /** Places the grid for the current settings and window size, and hides the marks when the feature is off. */
  function update() {
    const view = sources.viewport();
    const viewText = `${view.width} x ${view.height} at ${view.dpr}`;
    if (viewText !== barView) blackBar = 0;
    barView = viewText;
    if (!(ritual ? sources.ritualOn() : sources.stashOn())) state.open = false;
    state.size = ritual ? RITUAL_SIZE : tabSize(state.quad);
    state.grid = ritual
      ? ritualGrid(view, ritual)
      : stashGrid(view, state, sources.correction(), blackBar);
  }

  /** Shows the marks when the frame shows a tab, and returns whether it does. */
  function show(frame: GameFrame): boolean {
    placeRitual(null);
    const isSeen = lookBesideBar(frame);
    if (isSeen) {
      state.open = true;
      update();
    }
    return isSeen;
  }

  /** Shows the buttons under a tab, or above the window of a Ritual, where the app takes no picture, with the items of a known tab or none. */
  function showWithoutPicture(isRitual: boolean, tab: KnownTab = NO_TAB) {
    Object.assign(state, tab.layout);
    // A new list each time, which makes the pricers forget the last tab
    state.items = [...tab.items];
    placeRitual(isRitual ? RITUAL_PLACES[0] : null);
    state.open = true;
    update();
  }

  function hide() {
    state.open = false;
    if (ritual) placeRitual(null);
  }

  return { state, update, show, showRitual, showWithoutPicture, hide };
}
