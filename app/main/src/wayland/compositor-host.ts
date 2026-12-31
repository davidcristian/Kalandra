import type { Point } from "electron";
import type { Logger } from "../RemoteLogger";
import type { PointerTracker } from "../shortcuts/input-backend";
import type { OverlayHost } from "../windowing/overlay-host";
import type { DbusClient } from "./dbus-client";

/**
 * Compositor-specific overlay host, pointer tracker and portal prompt coordinator for native Wayland.
 * Each supported desktop environment implements this interface and registers a factory in `wayland-backend.ts`.
 */
export interface WaylandCompositorHost extends OverlayHost, PointerTracker {
  /** Logical pointer position relative to `targetBounds` origin, matching Wayland's `window.screenX === 0`. */
  readonly cursorPos: Point;
  /** Hides or restores the overlay while an interactive XDG portal dialog is open. */
  setPortalPrompt: (active: boolean) => void;
  /** Waits briefly for a pending `focusTarget()` request to confirm game focus, or returns false right away. */
  waitForTargetFocus?: () => Promise<boolean>;
  dispose: () => Promise<void>;
}

/** Creates a compositor host bound to the active session D-Bus client. */
export type WaylandCompositorFactory = (
  dbus: DbusClient,
  logger: Pick<Logger, "write">,
) => WaylandCompositorHost;
