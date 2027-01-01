import type { BrowserWindow, Rectangle } from "electron";
import type { EventEmitter } from "node:events";
import {
  OverlayController,
  OVERLAY_WINDOW_OPTS,
} from "electron-overlay-window";

/** Platform layer that tracks the game window and manages overlay focus. */
export interface OverlayHost {
  readonly events: EventEmitter;
  readonly targetBounds: Rectangle;
  /** True when `targetBounds` are already in logical DIPs rather than physical screen pixels. */
  readonly usesLogicalCoords: boolean;
  readonly targetHasFocus: boolean;
  readonly windowOpts: Electron.BrowserWindowConstructorOptions;
  attachByTitle: (
    window: BrowserWindow | undefined,
    title: string,
    options: { hasTitleBarOnMac?: boolean },
  ) => void;
  activateOverlay: () => void;
  focusTarget: () => void;
}

/** Returns the default overlay host backed by `electron-overlay-window`. */
export function electronOverlayHost(): OverlayHost {
  return {
    get events() {
      return OverlayController.events;
    },
    get targetBounds() {
      return OverlayController.targetBounds;
    },
    usesLogicalCoords: false,
    get targetHasFocus() {
      return OverlayController.targetHasFocus;
    },
    get windowOpts() {
      return OVERLAY_WINDOW_OPTS;
    },
    attachByTitle(window, title, options) {
      OverlayController.attachByTitle(window, title, options);
    },
    activateOverlay() {
      OverlayController.activateOverlay();
    },
    focusTarget() {
      OverlayController.focusTarget();
    },
  };
}
