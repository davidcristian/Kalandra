/** Finds the place that a player means who presses a direction. */

export type Direction = "up" | "down" | "left" | "right";
export type Box = Pick<DOMRect, "left" | "top" | "right" | "bottom">;

/** How much more a gap to the side counts than one in the direction, so a press stays in its row or column. */
const SIDE_WEIGHT = { up: 2, down: 2, left: 6, right: 6 };
/** Between boxes with the same gaps, the one with the closer middle comes first. */
const MIDDLE_WEIGHT = 0.1;

/** Returns the box turned so that the direction points to higher `left` values. */
function turn(box: Box, direction: Direction): Box {
  const { left, top, right, bottom } = box;
  switch (direction) {
    case "right":
      return box;
    case "left":
      return { left: -right, right: -left, top, bottom };
    case "down":
      return { left: top, right: bottom, top: left, bottom: right };
    case "up":
      return { left: -bottom, right: -top, top: left, bottom: right };
  }
}

/** Returns the index of the nearest box in the direction, or -1 when none is there. */
export function nearestIn(
  direction: Direction,
  from: Box,
  boxes: readonly Box[],
): number {
  const start = turn(from, direction);
  let nearest = -1;
  let lowest = Infinity;
  boxes.forEach((box, at) => {
    const { left, right, top, bottom } = turn(box, direction);
    // A box that is mostly beside the start, such as a wide title over it, is not in the direction
    if ((left + right) / 2 <= start.right) return;
    const ahead = Math.max(0, left - start.right);
    const aside = Math.max(0, top - start.bottom, start.top - bottom);
    const middles = Math.abs(top + bottom - start.top - start.bottom) / 2;
    const cost =
      ahead + aside * SIDE_WEIGHT[direction] + middles * MIDDLE_WEIGHT;
    if (cost < lowest) {
      lowest = cost;
      nearest = at;
    }
  });
  return nearest;
}
