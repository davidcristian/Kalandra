/** Lets the user drag a panel by its title bar, and keeps the panel in reach. */

export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}
export type Box = Point & Size;

export const NOT_MOVED: Point = { x: 0, y: 0 };

/** How far the cursor moves, in CSS pixels, before a press is a drag. A shorter one is a click on the bar's button. */
const CLICK_DISTANCE = 4;
/** How much of the title bar stays on the screen, in CSS pixels, so that the user can always drag it back. */
const REACH = { width: 100, height: 24 };

/** Follows the cursor from a press on a title bar to the release, and passes how far it is from the press. */
export function dragTitleBar(
  press: MouseEvent,
  onMove: (moved: Point) => void,
): void {
  if (press.button !== 0) return;
  press.preventDefault(); // The drag would select text
  let isDragging = false;
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", end);

  function move(e: MouseEvent) {
    // The release went to another program
    if (e.buttons === 0) return end();
    const moved = {
      x: e.clientX - press.clientX,
      y: e.clientY - press.clientY,
    };
    isDragging ||= Math.hypot(moved.x, moved.y) >= CLICK_DISTANCE;
    if (isDragging) onMove(moved);
  }

  function end() {
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", end);
    if (!isDragging) return;
    // The browser sends the click right after the release, to the button that the drag started on
    document.addEventListener("click", stopClick, { capture: true });
    setTimeout(() => {
      document.removeEventListener("click", stopClick, { capture: true });
    });
  }
}

function stopClick(e: Event) {
  e.stopPropagation();
}

/** Returns the offset of a drag, limited so that a part of the panel's title bar stays in view. */
export function withinReach(offset: Point, panel: Box, view: Size): Point {
  return {
    x: clamp(
      offset.x,
      REACH.width - panel.x - panel.width,
      view.width - REACH.width - panel.x,
    ),
    y: clamp(offset.y, -panel.y, view.height - REACH.height - panel.y),
  };
}

/** Returns the offset nearest to `offset` that shows the whole box, or 0 along a side the box is too long for. */
export function wholeInView(offset: Point, box: Box, view: Size): Point {
  return {
    x: fit(offset.x, box.x, box.width, view.width),
    y: fit(offset.y, box.y, box.height, view.height),
  };
}

function fit(offset: number, start: number, length: number, space: number) {
  return length > space ? 0 : clamp(offset, -start, space - start - length);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** The element's place in its parent without its `translate` and animation, which do not change the layout. */
export function layoutBox(element: HTMLElement): Box {
  return {
    x: element.offsetLeft,
    y: element.offsetTop,
    width: element.offsetWidth,
    height: element.offsetHeight,
  };
}

/** Returns the CSS `translate` for an offset. An animation's `transform` leaves it as it is. */
export function translateBy({ x, y }: Point): string | undefined {
  return x === 0 && y === 0 ? undefined : `${x}px ${y}px`;
}
