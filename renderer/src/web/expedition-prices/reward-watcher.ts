import { shallowReactive } from "vue";
import type { TextReading } from "@ipc/text-reading";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import type { FrameSource } from "@/web/stash-prices/frame-source";
import { frameMapping, type Viewport } from "@/web/stash-prices/stash-grid";
import { findPanelRows, PANEL_AREA, type PanelRow } from "./panel-rows";
import { type RewardText, parseReward } from "./reward-names";
import {
  rewardTextBox,
  type TextBox,
  type TextImage,
  textOnlyImage,
} from "./reward-text-image";

/** The time between two frames that the watcher reads while it sees the panel, at the capture's frame rate. */
export const FRAME_MS = 100;

/** Without the panel the watcher reads one of this many frames, since it then runs all the time in a map. */
export const IDLE_FRAMES = 2;

/** The wait before the watcher tries again after the capture or a reading failed. */
export const RETRY_MS = 30_000;

/** The frames in a row that must miss the panel to close it. */
export const FRAMES_TO_CLOSE = 3;

/** The frames in a row that must show other rows to remove the prices, since the game can light one frame differently. */
export const FRAMES_TO_CHANGE = 2;

// The window height, in pixels, that a frame is scaled to for finding the panel
const SEARCH_HEIGHT = 720;
// How far a row or its text can move between two frames that show the same rewards, as a share of the window's height
const SAME_PLACE = 0.006;

/** A row of the open panel, in CSS pixels of the overlay, and the reward it names. */
export interface PanelReward {
  left: number;
  top: number;
  width: number;
  height: number;
  reward: RewardText;
}

export interface WatcherState {
  /** The rewards of the open panel, and none while no panel is open or it is not read yet. */
  rewards: PanelReward[];
}

export interface WatcherSources {
  /** Whether a frame could show the panel now. */
  wanted: () => boolean;
  viewport: () => Viewport;
  openCapture: () => Promise<FrameSource>;
  readText: (image: TextImage) => Promise<TextReading>;
  /** Writes a line to main's log. */
  log: (message: string) => void;
}

interface FoundPanel {
  rows: PanelRow[];
  /** The top of each row and the left edge of its text, by which two frames show the same rewards. */
  places: number[];
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function samePanel(a: FoundPanel | null, b: FoundPanel): boolean {
  return (
    a !== null &&
    a.places.length === b.places.length &&
    a.places.every(
      (place, i) => Math.abs(place - b.places[i]) <= SAME_PLACE * SEARCH_HEIGHT,
    )
  );
}

function lineText(reading: TextReading, box: TextBox, offset: number): string {
  if ("error" in reading) return "";
  return reading.lines
    .filter(({ top, bottom }) => {
      const middle = (top + bottom) / 2 + offset;
      return middle >= box.top && middle <= box.top + box.height;
    })
    .map((line) => line.text)
    .join(" ");
}

/** Creates the watcher of the Runeshape Combinations panel, which reads the text once each time the panel changes. */
export function createRewardWatcher(sources: WatcherSources) {
  const state = shallowReactive<WatcherState>({ rewards: [] });
  let frames: FrameSource | null = null;
  let opening = 0;
  let openings = 0;
  let frameTimer: ReturnType<typeof setInterval> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let lastSeen: FoundPanel | null = null;
  let lastRead: FoundPanel | null = null;
  let missed = 0;
  let changed = 0;
  let skipped = 0;
  // Counts the panels, so a reading that ends after its panel changed is dropped
  let panel = 0;
  let reading = false;
  let lastLogged: string | null = null;

  function forgetPanel() {
    panel++;
    lastSeen = null;
    lastRead = null;
    missed = 0;
    changed = 0;
    state.rewards = [];
  }

  function stop() {
    if (frameTimer !== null) clearInterval(frameTimer);
    if (retryTimer !== null) clearTimeout(retryTimer);
    frameTimer = null;
    retryTimer = null;
    frames?.close();
    frames = null;
    opening = 0;
    forgetPanel();
  }

  function fail(message: string) {
    stop();
    if (message !== lastLogged) {
      lastLogged = message;
      sources.log(`Expedition prices stopped for 30 seconds: ${message}`);
    }
    retryTimer = setTimeout(() => {
      retryTimer = null;
      update();
    }, RETRY_MS);
  }

  /** Reads the part of the newest frame that can show the panel, with the window `height` pixels high or less. */
  function readArea(source: FrameSource, height: number) {
    const size = source.size();
    if (size === null) return null;
    const mapping = frameMapping(size, sources.viewport());
    const windowHeight = sources.viewport().height * mapping.scale;
    const scale = Math.min(1, height / windowHeight);
    const frame: PixelImage = source.read({
      width: Math.min(
        size.width,
        Math.round(mapping.left + PANEL_AREA.width * windowHeight),
      ),
      height: Math.min(
        size.height,
        Math.round(mapping.top + PANEL_AREA.height * windowHeight),
      ),
      scale,
    });
    // The title bar of a windowed game can be brighter than the panel's paper, by which the rows are found
    const titleLines = Math.round(mapping.top * scale);
    const image: PixelImage = {
      width: frame.width,
      height: frame.height - titleLines,
      data: frame.data.subarray(titleLines * frame.width * 4),
    };
    return {
      image,
      scale,
      mapping: { ...mapping, top: mapping.top - titleLines / scale },
      windowHeight: windowHeight * scale,
    };
  }

  function findPanel(source: FrameSource): FoundPanel | null {
    const area = readArea(source, SEARCH_HEIGHT);
    if (area === null) return null;
    const rows = findPanelRows(area.image, area.windowHeight);
    if (rows.length === 0) return null;
    return {
      rows,
      places: rows.flatMap((row) => [
        row.top,
        rewardTextBox(area.image, row, area.windowHeight)?.left ?? 0,
      ]),
    };
  }

  async function readPanel(source: FrameSource, found: FoundPanel) {
    const current = panel;
    const area = readArea(source, Infinity);
    if (area === null) return;
    const { image, mapping, windowHeight } = area;
    const grow = windowHeight / Math.min(SEARCH_HEIGHT, windowHeight);
    const texts = found.rows.flatMap((small) => {
      const row: PanelRow = {
        ...small,
        left: Math.round(small.left * grow),
        top: Math.round(small.top * grow),
        width: Math.round(small.width * grow),
        height: Math.round(small.height * grow),
      };
      const box = rewardTextBox(image, row, windowHeight);
      return box ? [{ row, box }] : [];
    });
    if (texts.length === 0) return;
    const { image: textImage, top } = textOnlyImage(
      image,
      texts.map(({ box }) => box),
    );
    reading = true;
    let result: TextReading;
    try {
      result = await sources.readText(textImage);
    } catch (error) {
      result = { error: errorText(error) };
    } finally {
      reading = false;
    }
    if (current !== panel) return;
    if ("error" in result) {
      fail(result.error);
      return;
    }
    lastLogged = null;
    state.rewards = texts.map(({ row, box }) => ({
      left: (row.left - mapping.left) / mapping.scale,
      top: (row.top - mapping.top) / mapping.scale,
      width: row.width / mapping.scale,
      height: row.height / mapping.scale,
      reward: parseReward(lineText(result, box, top)),
    }));
  }

  function readFrame() {
    if (frames === null) return;
    if (frames.ended()) {
      fail("the capture ended");
      return;
    }
    if (lastSeen === null && ++skipped < IDLE_FRAMES) return;
    skipped = 0;
    try {
      const found = findPanel(frames);
      if (found === null) {
        missed++;
        if (missed >= FRAMES_TO_CLOSE && lastSeen !== null) forgetPanel();
        return;
      }
      missed = 0;
      const settled = samePanel(lastSeen, found);
      lastSeen = found;
      if (samePanel(lastRead, found)) {
        changed = 0;
        return;
      }
      if (++changed < FRAMES_TO_CHANGE && lastRead !== null) return;
      if (state.rewards.length > 0) {
        panel++;
        state.rewards = [];
      }
      // A list that still scrolls or opens would be read half drawn
      if (!settled || reading) return;
      lastRead = found;
      void readPanel(frames, found).catch((error: unknown) => {
        fail(errorText(error));
      });
    } catch (error) {
      fail(errorText(error));
    }
  }

  async function start() {
    const own = ++openings;
    opening = own;
    let source: FrameSource;
    try {
      source = await sources.openCapture();
    } catch (error) {
      if (opening === own) fail(errorText(error));
      return;
    }
    if (opening !== own) {
      source.close();
      return;
    }
    opening = 0;
    frames = source;
    frameTimer = setInterval(readFrame, FRAME_MS);
  }

  /** Starts or stops the capture when `wanted()` changed. */
  function update() {
    if (!sources.wanted()) {
      stop();
      return;
    }
    if (frames === null && opening === 0 && retryTimer === null) void start(); // start() handles its own failure
  }

  return { state, update };
}
