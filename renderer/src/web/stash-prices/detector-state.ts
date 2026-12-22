/** The state of the stash tab detector, and what it reads from the app. */

import type { FrameSource } from "./frame-source";
import type { Grid, GridCorrection, Viewport } from "./stash-grid";
import type { StashListing } from "./stash-listings";
import type { TabMatch } from "./tab-match";

/** Why the capture does not run, or what it does. */
export type CaptureStatus =
  | "browser"
  | "not-windows"
  | "off"
  | "setting-off"
  | "no-items"
  | "no-stash"
  | "paused"
  | "starting"
  | "running"
  | "failed";

export interface DetectorState {
  /** Whether the stash shows the tab, as the capture saw it or the hotkey set it. */
  open: boolean;
  source: "capture" | "hotkey";
  quad: boolean;
  /** Whether the tab is in a folder, as the last frame that showed it had it; true before one did. */
  folder: boolean;
  /** The tab's grid in CSS pixels of the overlay. */
  grid: Grid;
  capture: CaptureStatus;
  /** Why the last capture failed. */
  error: string | null;
  /** How the last frame matched the listings, or the last frame that showed the tab. */
  match: TabMatch | null;
}

export interface DetectorSettings {
  enabled: boolean;
  /** Whether the user lets Windows capture the game window. */
  capture: boolean;
  tabName: string;
  correction: GridCorrection;
}

export interface DetectorSources {
  settings: () => DetectorSettings;
  listings: () => readonly StashListing[];
  /** Why this page cannot capture the game window, or null when it can. */
  platform: () => "browser" | "not-windows" | null;
  /** Whether the player is in an area without a stash; false when the area is not known. */
  awayFromStash: () => boolean;
  gameActive: () => boolean;
  viewport: () => Viewport;
  openCapture: () => Promise<FrameSource>;
  /** Called when the tab closes with other items than the listings. */
  tabChanged: () => void;
  /** Writes a line to main's log. */
  log: (message: string) => void;
}
