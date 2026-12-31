import { brightness } from "@/web/expedition-prices/panel-rows";
import type { PixelImage } from "@/web/stash-prices/cell-classifier";

// The text has the brightest pixels of the box, far above its wood
const MIN_CONTRAST = 60;
// A point that is this weak or stronger, but too weak for a shape, makes the number uncertain
const FAINT = 0.2;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A connected part of the text, by its first and last columns and lines. */
export interface Shape {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const widthOf = ({ left, right }: Shape) => right - left + 1;
export const heightOf = ({ top, bottom }: Shape) => bottom - top + 1;

/** A part of an image, with each pixel as 0 for the ground to 1 for the text. */
export class Ink {
  constructor(
    readonly width: number,
    readonly height: number,
    private readonly levels: Float32Array,
    /** The level from which a pixel is part of a shape. */
    private readonly edge: number,
  ) {}

  at(x: number, y: number): number {
    return this.levels[y * this.width + x];
  }

  /** Returns the connected parts of the text, from the left. */
  shapes(): Shape[] {
    const seen = new Uint8Array(this.levels.length);
    const shapes: Shape[] = [];
    for (let start = 0; start < seen.length; start++) {
      if (seen[start] || this.levels[start] < this.edge) continue;
      shapes.push(this.fill(start, seen));
    }
    return shapes.sort((a, b) => a.left - b.left);
  }

  /** Returns whether the edge of the box cuts a shape. */
  isCut({ left, right, top, bottom }: Shape): boolean {
    const ends = right === this.width - 1 || bottom === this.height - 1;
    return left === 0 || top === 0 || ends;
  }

  /** Returns whether an area has a point too weak for a shape, which is not the soft edge of one. */
  hasFaintPoint({ left, right, top, bottom }: Shape): boolean {
    for (let y = top; y <= Math.min(bottom, this.height - 2); y++) {
      for (let x = left; x <= right; x++) {
        if (this.at(x, y) >= FAINT && !this.isNearShape(x, y)) return true;
      }
    }
    return false;
  }

  private isNearShape(x: number, y: number): boolean {
    for (const ny of [y - 1, y, y + 1]) {
      for (const nx of [x - 1, x, x + 1]) {
        if (this.at(nx, ny) >= this.edge) return true;
      }
    }
    return false;
  }

  private fill(start: number, seen: Uint8Array): Shape {
    const shape = { left: Infinity, right: 0, top: Infinity, bottom: 0 };
    const open = [start];
    seen[start] = 1;
    for (let i = open.pop(); i !== undefined; i = open.pop()) {
      const x = i % this.width;
      const y = Math.floor(i / this.width);
      shape.left = Math.min(shape.left, x);
      shape.right = Math.max(shape.right, x);
      shape.top = Math.min(shape.top, y);
      shape.bottom = Math.max(shape.bottom, y);
      for (let ny = Math.max(0, y - 1); ny <= y + 1; ny++) {
        for (let nx = Math.max(0, x - 1); nx <= x + 1; nx++) {
          const next = ny * this.width + nx;
          if (nx >= this.width || ny >= this.height || seen[next]) continue;
          if (this.levels[next] < this.edge) continue;
          seen[next] = 1;
          open.push(next);
        }
      }
    }
    return shape;
  }

  /** Returns the mean levels of a shape that is cut into `columns` x `rows` cells, line by line. */
  cells(shape: Shape, columns: number, rows: number): number[] {
    const width = widthOf(shape) / columns;
    const height = heightOf(shape) / rows;
    return Array.from({ length: columns * rows }, (_, i) =>
      this.mean(
        shape,
        shape.left + (i % columns) * width,
        shape.top + Math.floor(i / columns) * height,
        width,
        height,
      ),
    );
  }

  /** Returns the mean level of an area of a shape, whose sides can be inside a pixel. */
  private mean(
    shape: Shape,
    x: number,
    y: number,
    width: number,
    height: number,
  ): number {
    let sum = 0;
    for (let py = Math.floor(y); py < y + height; py++) {
      for (let px = Math.floor(x); px < x + width; px++) {
        const across = Math.min(px + 1, x + width) - Math.max(px, x);
        const down = Math.min(py + 1, y + height) - Math.max(py, y);
        if (px <= shape.right && py <= shape.bottom) {
          sum += this.at(px, py) * across * down;
        }
      }
    }
    return sum / (width * height);
  }
}

/** Returns the text in a box of an image, whose shapes start at the level `edge`, or null without a bright one. */
export function inkOf(image: PixelImage, box: Box, edge: number): Ink | null {
  const levels = new Float32Array(box.width * box.height);
  for (let i = 0; i < levels.length; i++) {
    const x = box.left + (i % box.width);
    const y = box.top + Math.floor(i / box.width);
    const isInside = x >= 0 && y >= 0 && x < image.width && y < image.height;
    levels[i] = isInside ? brightness(image, x, y) : 0;
  }
  const sorted = levels.slice().sort();
  const ground = sorted[Math.floor(sorted.length / 2)];
  const contrast = sorted[sorted.length - 1] - ground;
  if (!(contrast >= MIN_CONTRAST)) return null;
  return new Ink(
    box.width,
    box.height,
    levels.map((level) => Math.max(0, (level - ground) / contrast)),
    edge,
  );
}
