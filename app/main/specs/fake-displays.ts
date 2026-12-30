import { EventEmitter } from "node:events";
import type { Point, Rectangle } from "electron";
import { FakeSession } from "./fake-session";

/** A display with its place in screen pixels and in DIPs, and its scale. */
export interface FakeDisplay {
  pixels: Rectangle;
  dips: Point;
  scale: number;
}

function overlap(a: Rectangle, b: Rectangle): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, width) * Math.max(0, height);
}

function largestOverlap(
  displays: FakeDisplay[],
  place: (display: FakeDisplay) => Rectangle,
  rect: Rectangle,
): FakeDisplay {
  return displays.reduce((best, display) =>
    overlap(place(display), rect) > overlap(place(best), rect) ? display : best,
  );
}

const inPixels = (display: FakeDisplay) => display.pixels;
const inDips = ({ dips, pixels, scale }: FakeDisplay) => ({
  ...dips,
  width: pixels.width / scale,
  height: pixels.height / scale,
});

/** Stands in for Electron's `screen`: converts with the scale of the display that a rectangle is mostly on. */
export class FakeScreen extends EventEmitter {
  displays: FakeDisplay[] = [];
  cursor: Point = { x: 0, y: 0 };

  getCursorScreenPoint = () => this.cursor;

  getDisplayMatching = (dips: Rectangle) => {
    const display = largestOverlap(this.displays, inDips, dips);
    return { scaleFactor: display.scale, bounds: inDips(display) };
  };

  /** Rounds outward, as Electron does. */
  toDips(display: FakeDisplay, pixels: Rectangle): Rectangle {
    const left = (pixels.x - display.pixels.x) / display.scale;
    const top = (pixels.y - display.pixels.y) / display.scale;
    const x = Math.floor(left);
    const y = Math.floor(top);
    return {
      x: display.dips.x + x,
      y: display.dips.y + y,
      width: Math.ceil(left + pixels.width / display.scale) - x,
      height: Math.ceil(top + pixels.height / display.scale) - y,
    };
  }

  toPixels(dips: Rectangle): Rectangle {
    const display = largestOverlap(this.displays, inDips, dips);
    return {
      x: display.pixels.x + (dips.x - display.dips.x) * display.scale,
      y: display.pixels.y + (dips.y - display.dips.y) * display.scale,
      width: dips.width * display.scale,
      height: dips.height * display.scale,
    };
  }

  displayOf(pixels: Rectangle): FakeDisplay {
    return largestOverlap(this.displays, inPixels, pixels);
  }

  screenToDipPoint = ({ x, y }: Point): Point => {
    const { dips, pixels, scale } = this.displayOf({
      ...{ x, y },
      ...{ width: 1, height: 1 },
    });
    return {
      x: dips.x + (x - pixels.x) / scale,
      y: dips.y + (y - pixels.y) / scale,
    };
  };

  getDisplayNearestPoint = ({ x, y }: Point) =>
    this.getDisplayMatching({ x, y, width: 1, height: 1 });

  screenToDipRect = (window: FakePlacedWindow | null, pixels: Rectangle) =>
    this.toDips(this.displayOf(window ? window.pixels : pixels), pixels);
}

/** Stands in for the overlay's `BrowserWindow`, with its place on the screen in pixels. */
export class FakePlacedWindow extends EventEmitter {
  pixels: Rectangle = { x: 0, y: 0, width: 800, height: 600 };
  /** The largest width that the system gives the window. */
  maxWidth = Infinity;
  /** The calls of `setBounds()`. */
  placements = 0;
  readonly webContents = Object.assign(new EventEmitter(), {
    session: new FakeSession(),
    getUserAgent: () => "",
    setUserAgent: () => {},
    setWindowOpenHandler: () => {},
  });

  constructor(private readonly screen: FakeScreen) {
    super();
  }

  setMenu() {}

  getBounds = () =>
    this.screen.toDips(this.screen.displayOf(this.pixels), this.pixels);

  setBounds(dips: Rectangle) {
    this.placements++;
    const pixels = this.screen.toPixels(dips);
    this.resizeTo({ ...pixels, width: Math.min(pixels.width, this.maxWidth) });
  }

  /** Changes the place without a call from main, as Windows or a drag of an edge does. */
  resizeTo(pixels: Rectangle) {
    this.pixels = pixels;
    this.emit("resize");
    this.emit("move");
  }
}
