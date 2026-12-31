import { Rectangle, Point, screen } from "electron";
import {
  type PointerEvent,
  type PointerTracker,
  uiohookPointerTracker,
} from "../shortcuts/input-backend";
import type { OverlayWindow } from "./OverlayWindow";
import type { ServerEvents } from "../server";

export class WidgetAreaTracker {
  private holdKey!: string;
  private from!: Point;
  private area!: Rectangle;
  private closeThreshold!: number;
  constructor(
    private server: ServerEvents,
    private overlay: OverlayWindow,
    private readonly pointer: PointerTracker = uiohookPointerTracker(),
  ) {
    this.server.onEventAnyClient("OVERLAY->MAIN::track-area", (opts) => {
      this.holdKey = opts.holdKey;

      if (this.pointer.usesLogicalCoords) {
        this.closeThreshold = opts.closeThreshold;
        this.from = opts.from;
        this.area = opts.area;
      } else if (process.platform === "win32") {
        this.closeThreshold = opts.closeThreshold * opts.dpr;
        this.from = screen.dipToScreenPoint(opts.from);
        this.area = screen.dipToScreenRect(null, roundRect(opts.area));
      } else if (process.platform === "linux") {
        this.closeThreshold = opts.closeThreshold * opts.dpr;

        const display = screen.getDisplayNearestPoint(opts.from);
        const scaleX = (value: number) =>
          scaleNumberByDisplay(
            value,
            display.bounds.x,
            display.nativeOrigin.x,
            display.scaleFactor,
          );
        const scaleY = (value: number) =>
          scaleNumberByDisplay(
            value,
            display.bounds.y,
            display.nativeOrigin.y,
            display.scaleFactor,
          );

        this.from = {
          x: scaleX(opts.from.x),
          y: scaleY(opts.from.y),
        };

        this.area = roundRect({
          x: scaleX(opts.area.x),
          y: scaleY(opts.area.y),
          width: opts.area.width * display.scaleFactor,
          height: opts.area.height * display.scaleFactor,
        });
      } else {
        this.closeThreshold = opts.closeThreshold;
        this.from = opts.from;
        this.area = opts.area;
      }

      this.pointer.start(this.handleMouseMove, this.handleMouseDown);
    });
  }

  removeListeners() {
    this.pointer.stop();
  }

  private readonly handleMouseMove = (e: PointerEvent) => {
    const modifier = e.ctrlKey ? "Ctrl" : e.altKey ? "Alt" : undefined;
    if (
      !this.overlay.isInteractable &&
      this.pointer.reportsModifiers === false &&
      !isPointInsideRect(this.from, this.area) &&
      isPointInsideRect(e, this.area)
    ) {
      this.overlay.assertOverlayActive();
    } else if (!this.overlay.isInteractable && modifier !== this.holdKey) {
      const distance = Math.hypot(e.x - this.from.x, e.y - this.from.y);
      if (distance > this.closeThreshold) {
        this.server.sendEventTo("broadcast", {
          name: "MAIN->OVERLAY::hide-exclusive-widget",
          payload: undefined,
        });
        this.removeListeners();
      }
    } else if (isPointInsideRect(e, this.area)) {
      this.overlay.assertOverlayActive();
    } else if (this.overlay.isInteractable) {
      this.removeListeners();
      this.overlay.assertGameActive();
    }
  };

  private readonly handleMouseDown = (e: PointerEvent) => {
    if (isPointInsideRect(e, this.area)) {
      this.removeListeners();
      this.overlay.assertOverlayActive();
    }
  };
}

function isPointInsideRect(point: Point, rect: Rectangle) {
  return (
    point.x > rect.x &&
    point.x < rect.x + rect.width &&
    point.y > rect.y &&
    point.y < rect.y + rect.height
  );
}

function roundRect(rect: Rectangle) {
  // Electron's screen methods accept only integer coordinates
  return {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
}
function scaleNumberByDisplay(
  value: number,
  boundValue: number,
  nativeValue: number,
  scaleFactor: number,
) {
  return (value - boundValue + nativeValue) * scaleFactor;
}
