import { type Box, type Size, wholeInView } from "@/web/ui/drag-title-bar";
import type { Anchor } from "./widgets";

/**
 * Returns the anchor of a widget that was at `box` and moved by `moved`, kept whole on the screen. The anchor is the
 * corner nearest to the corner of the screen, so that a widget that grows does so towards the middle.
 */
export function anchorAfterDrag(
  box: Box,
  moved: { x: number; y: number },
  view: Size,
): Anchor {
  const offset = wholeInView(moved, box, view);
  const left = box.x + offset.x;
  const top = box.y + offset.y;
  const isRight = left + box.width / 2 > view.width / 2;
  const isBottom = top + box.height / 2 > view.height / 2;
  return {
    pos: `${isBottom ? "b" : "t"}${isRight ? "r" : "l"}`,
    x: ((isRight ? left + box.width : left) / view.width) * 100,
    y: ((isBottom ? top + box.height : top) / view.height) * 100,
  };
}
