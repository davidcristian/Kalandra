import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mouse } from "@specs/fake-mouse";
import {
  dragTitleBar,
  type Point,
  translateBy,
  wholeInView,
  withinReach,
} from "@/web/ui/drag-title-bar";

const VIEW = { width: 1920, height: 1080 };
const PANEL = { x: 560, y: 0, width: 800, height: 648 };

describe("withinReach", () => {
  it.each([
    ["in view", { x: 40, y: 200 }, { x: 40, y: 200 }],
    ["off the right", { x: 5000, y: 0 }, { x: 1260, y: 0 }],
    ["off the left", { x: -5000, y: 0 }, { x: -1260, y: 0 }],
    ["off the bottom", { x: 0, y: 5000 }, { x: 0, y: 1056 }],
  ])("keeps the title bar of a panel dragged %s in reach", (_, to, kept) => {
    expect(withinReach(to, PANEL, VIEW)).toEqual(kept);
  });

  it("never moves the title bar above the screen", () => {
    expect(withinReach({ x: 0, y: -300 }, { ...PANEL, y: 40 }, VIEW).y).toBe(
      -40,
    );
  });
});

describe("wholeInView", () => {
  it("moves a panel that is partly off the screen back, and leaves one in view where it is", () => {
    expect(wholeInView({ x: 1200, y: 900 }, PANEL, VIEW)).toEqual({
      x: 560,
      y: 432,
    });
    expect(wholeInView({ x: -900, y: 10 }, PANEL, VIEW)).toEqual({
      x: -560,
      y: 10,
    });
  });

  it("puts a panel that is larger than the screen at its usual place", () => {
    const small = { width: 640, height: 480 };

    expect(wholeInView({ x: 70, y: 90 }, { ...PANEL, x: -80 }, small)).toEqual({
      x: 0,
      y: 0,
    });
  });
});

describe("translateBy", () => {
  it("sets nothing on a panel at its usual place", () => {
    expect(translateBy({ x: 0, y: 0 })).toBeUndefined();
    expect(translateBy({ x: 0, y: -5 })).toBe("0px -5px");
  });
});

describe("dragTitleBar", () => {
  let page: EventTarget;
  let moves: Point[];

  beforeEach(() => {
    vi.useFakeTimers();
    page = new EventTarget();
    vi.stubGlobal("document", page);
    moves = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const start = (more?: { button: number }) =>
    dragTitleBar(mouse("mousedown", 900, 10, more), (moved) =>
      moves.push(moved),
    );

  /** Whether a click reaches the button under the cursor. */
  function clickArrives() {
    let arrives = true;
    const stopPropagation = () => {
      arrives = false;
    };
    page.dispatchEvent(Object.assign(new Event("click"), { stopPropagation }));
    return arrives;
  }

  it("follows the cursor from the press until the release", () => {
    start();
    page.dispatchEvent(mouse("mousemove", 950, 110));
    page.dispatchEvent(mouse("mousemove", 901, 10));
    page.dispatchEvent(mouse("mouseup", 901, 10));
    page.dispatchEvent(mouse("mousemove", 100, 100));

    expect(moves).toEqual([
      { x: 50, y: 100 },
      { x: 1, y: 0 },
    ]);
  });

  it("ends when the button was released over another program", () => {
    start();
    page.dispatchEvent(mouse("mousemove", 910, 20));
    page.dispatchEvent(mouse("mousemove", 990, 90, { buttons: 0 }));
    page.dispatchEvent(mouse("mousemove", 995, 95));

    expect(moves).toEqual([{ x: 10, y: 10 }]);
  });

  it("does not move with the right button", () => {
    start({ button: 2 });
    page.dispatchEvent(mouse("mousemove", 950, 110));

    expect(moves).toEqual([]);
  });

  it("leaves a press with a small movement a click", () => {
    start();
    page.dispatchEvent(mouse("mousemove", 902, 12));
    page.dispatchEvent(mouse("mouseup", 902, 12));

    expect(moves).toEqual([]);
    expect(clickArrives()).toBe(true);
  });

  it("stops the click that ends a drag, and no later one", () => {
    start();
    page.dispatchEvent(mouse("mousemove", 950, 110));
    page.dispatchEvent(mouse("mouseup", 950, 110));

    expect(clickArrives()).toBe(false);
    vi.runAllTimers();
    expect(clickArrives()).toBe(true);
  });
});
