import { shallowReactive } from "vue";
import type {
  CaptureStatus,
  DetectorSources,
  DetectorState,
} from "./detector-state";
import type { FrameSource } from "./frame-source";
import { readGridLayout } from "./grid-lines";
import {
  frameMapping,
  gridInFrame,
  needsQuad,
  sampleArea,
  scaleGrid,
  stashGrid,
  type TabLayout,
} from "./stash-grid";
import { countItemCells, readLayouts, type TabMatch } from "./tab-match";
import { createTabMemory } from "./tab-memory";

/** The time between two frames that the detector reads. A read took 20 ms at 2560 x 1440, most of it waiting. */
export const FRAME_MS = 100;

/** The wait before the detector asks for the capture again after it failed or ended. */
export const RETRY_MS = 30_000;

/** The frames in a row that must show the tab to open it, and that must miss it to close it. */
export const FRAMES_TO_CHANGE = 2;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Creates the detector of the open stash tab: the capture runs only while a frame can show the tab. */
export function createStashDetector(sources: DetectorSources) {
  const state = shallowReactive<DetectorState>({
    open: false,
    source: "capture",
    quad: false,
    folder: true,
    grid: { left: 0, top: 0, cell: 0 },
    capture: "off",
    error: null,
    match: null,
  });
  let frames: FrameSource | null = null;
  let opening = 0;
  let openings = 0;
  let frameTimer: ReturnType<typeof setInterval> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let captureOpen = false;
  let lastQuad: boolean | null = null;
  let seenFolder = true;
  let run = 0;
  let lastLogged: string | null = null;
  const memory = createTabMemory();
  let wasAway = false;
  let hadListings = false;
  let tabName = "";
  let quadTab = false;

  function blocked(): CaptureStatus | null {
    const listings = sources.listings();
    const settings = sources.settings();
    if (!settings.enabled) return "off";
    const platform = sources.platform();
    if (platform !== null) return platform;
    if (!settings.capture) return "setting-off";
    // The alignment view shows the grid of the tab in the frame, whatever the tab is
    const hasTab = countItemCells(listings) > 0 || memory.active();
    if (!hasTab && !settings.alignmentView) return "no-items";
    if (sources.awayFromStash()) return "no-stash";
    return sources.gameActive() ? null : "paused";
  }

  function placeGrid() {
    const { correction, quadTab: isQuad } = sources.settings();
    state.quad = lastQuad ?? isQuad;
    state.folder = seenFolder;
    state.grid = stashGrid(sources.viewport(), state, correction);
  }

  function stopCapture() {
    if (frameTimer !== null) clearInterval(frameTimer);
    frameTimer = null;
    frames?.close();
    frames = null;
    opening = 0;
    run = 0;
  }

  function stopRetry() {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
  }

  function show(open: boolean) {
    captureOpen = open;
    run = 0;
    state.open = open;
    state.source = "capture";
    if (!open && memory.changed(sources.listings())) sources.tabChanged();
    placeGrid();
  }

  function fail(message: string) {
    stopCapture();
    // Without frames nothing would close the tab that the capture opened
    if (state.source === "capture") state.open = false;
    captureOpen = false;
    state.capture = "failed";
    state.error = message;
    if (message !== lastLogged) {
      lastLogged = message;
      sources.log(`Stash detection cannot capture the game window: ${message}`);
    }
    retryTimer = setTimeout(() => {
      retryTimer = null;
      update();
    }, RETRY_MS);
  }

  function readFrame() {
    if (frames === null) return;
    if (frames.ended()) {
      fail("the capture ended");
      return;
    }
    const size = frames.size();
    if (size === null) return;
    const view = sources.viewport();
    const { correction } = sources.settings();
    const mapping = frameMapping(size, view);
    // The grid of a tab in a folder reaches lowest, so its area holds the other one too
    const area = sampleArea(
      size,
      gridInFrame(
        stashGrid(view, { quad: false, folder: true }, correction),
        mapping,
      ),
    );
    const gridOf = (layout: TabLayout) =>
      scaleGrid(
        gridInFrame(stashGrid(view, layout, correction), mapping),
        area.scale,
      );
    let match: TabMatch;
    let shown: TabLayout | null;
    try {
      const image = frames.read(area);
      shown = readGridLayout(image, gridOf);
      match = memory.match(
        readLayouts(image, gridOf, sources.listings(), shown),
        captureOpen,
      );
    } catch (error) {
      fail(errorText(error));
      return;
    }
    state.match = match;
    // Another tab's grid does not move the marks before they close
    const layout = match.seen ? match : captureOpen ? null : shown;
    if (layout !== null) {
      lastQuad = layout.quad;
      seenFolder = layout.folder;
      if (state.quad !== lastQuad || state.folder !== seenFolder) placeGrid();
    }
    // The tab is open by the hotkey and in the frame, so from here the capture closes it
    if (match.seen && state.open && !captureOpen) show(true);
    // A run counts the frames in a row that differ from what the capture shows now
    run = match.seen === captureOpen ? 0 : run + 1;
    if (run >= FRAMES_TO_CHANGE) show(match.seen);
    if (blocked() !== null) update();
  }

  async function startCapture() {
    openings += 1;
    const attempt = openings;
    opening = attempt;
    state.capture = "starting";
    try {
      const opened = await sources.openCapture();
      if (opening !== attempt) {
        opened.close();
        return;
      }
      opening = 0;
      frames = opened;
      state.capture = "running";
      state.error = null;
      lastLogged = null;
      frameTimer = setInterval(readFrame, FRAME_MS);
    } catch (error) {
      if (opening !== attempt) return;
      fail(errorText(error));
    }
  }

  /** Starts or stops the capture for the current settings, listings, platform, area, game focus and window size. */
  function update() {
    const settings = sources.settings();
    if (settings.tabName !== tabName || settings.quadTab !== quadTab) {
      lastQuad = null;
    }
    // A quad tab stays one after the user takes out the items that show it
    if (needsQuad(sources.listings())) lastQuad = true;
    // Without listings any layout can be learned, so the first ones, or another tab, need a new look
    const hasListings = sources.listings().length > 0;
    const isSameTab = settings.tabName === tabName;
    if (hasListings !== hadListings || !isSameTab) {
      memory.forget();
      if (hasListings && isSameTab && state.open) memory.learn();
    }
    hadListings = hasListings;
    ({ tabName, quadTab } = settings);
    const reason = blocked();
    // The stash closes on the way to another area, also when no capture sees it
    const away = sources.awayFromStash();
    if (away && !wasAway) state.open = false;
    wasAway = away;
    placeGrid();
    if (reason !== null) {
      stopCapture();
      stopRetry();
      state.capture = reason;
      state.error = null;
      // A paused capture keeps what it saw, and the hotkey's choice stays until the feature is off
      if (reason !== "paused") captureOpen = false;
      if (
        reason === "off" ||
        (reason !== "paused" && state.source === "capture")
      ) {
        state.open = false;
        state.match = null;
      }
      return;
    }
    if (frames !== null || opening !== 0 || retryTimer !== null) return;
    void startCapture();
  }

  /** Shows the tab by hand and lets the capture learn how it looks, or hides it until the capture sees it open again. */
  function toggle() {
    if (!sources.settings().enabled) return;
    state.open = !state.open;
    state.source = "hotkey";
    if (state.open) memory.learn();
    else memory.forget();
    update();
  }

  function stop() {
    stopCapture();
    stopRetry();
    memory.forget();
    captureOpen = false;
    state.open = false;
    state.match = null;
  }

  return { state, update, toggle, stop };
}
