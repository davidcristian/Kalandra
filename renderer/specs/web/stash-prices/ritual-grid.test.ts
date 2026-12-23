import { describe, expect, it } from "vitest";
import { readGridLayout, readGridPlace } from "@/web/stash-prices/grid-lines";
import {
  RITUAL_PLACES,
  RITUAL_SIZE,
  ritualGrid,
} from "@/web/stash-prices/ritual-grid";
import { findRitualItems } from "@/web/stash-prices/ritual-items";
import {
  type GridCorrection,
  stashGrid,
  type TabLayout,
} from "@/web/stash-prices/stash-grid";
import { realRitual, realTab } from "./grid-captures";
import { mixColors } from "./mix-colors";

const VIEW = { width: 2000, height: 1124, dpr: 1 };
const NONE: GridCorrection = { unit: "px", left: 0, top: 0, cell: 0 };

describe("the Favours window of a Ritual", () => {
  const WITH_TRIBUTE = [
    "0,0 1x1",
    "1,0 1x1",
    "2,0 1x4",
    "0,1 2x3",
    "0,4 1x1",
    "0,5 2x3",
    "0,8 1x1",
    "0,9 1x1",
  ];
  const WITHOUT_TRIBUTE = [
    "0,0 1x1",
    "1,0 1x1",
    "0,1 1x1",
    "0,2 2x2",
    "0,4 1x4",
    "1,4 2x3",
    "0,8 2x2",
  ];

  it.each([
    ["keyboard", WITH_TRIBUTE, false],
    ["keyboard", WITH_TRIBUTE, true],
    ["controller", WITH_TRIBUTE, false],
    ["controller", WITH_TRIBUTE, true],
    ["no-tribute", WITHOUT_TRIBUTE, false],
    ["no-tribute", WITHOUT_TRIBUTE, true],
  ] as const)(
    "is found with its items, each of them whole: %s, %s, captured: %s",
    (shown, found, isCaptured) => {
      const { image: screenshot, gridOf } = realRitual(shown);
      const image = isCaptured ? mixColors(screenshot, 0, 0) : screenshot;
      const place = readGridPlace(image, RITUAL_PLACES, gridOf, RITUAL_SIZE);

      expect(place?.controller).toBe(shown === "controller");
      const items = findRitualItems(image, gridOf(place ?? RITUAL_PLACES[0]));
      expect(items.map(({ x, y, w, h }) => `${x},${y} ${w}x${h}`)).toEqual(
        found,
      );
    },
  );

  it.each(["keyboard", "controller"] as const)(
    "is no stash tab: %s",
    (shown) => {
      const { image, gridOf } = realRitual(shown);
      const crop = gridOf(RITUAL_PLACES[0]);
      const whole = ritualGrid(VIEW, RITUAL_PLACES[0]);
      const tabGrid = (layout: TabLayout) => {
        const grid = stashGrid(VIEW, layout, NONE);
        return {
          ...grid,
          left: grid.left + crop.left - whole.left,
          top: grid.top + crop.top - whole.top,
        };
      };

      expect(readGridLayout(image, tabGrid)).toBeNull();
    },
  );

  it("is not found in a stash tab", () => {
    for (const controller of [false, true]) {
      const tab = { quad: false, folder: true, controller };
      const { image, gridOf } = realTab(tab);
      const crop = gridOf(tab);
      const whole = stashGrid({ ...VIEW, height: 1125 }, tab, NONE);
      const place = readGridPlace(
        image,
        RITUAL_PLACES,
        (at) => {
          const grid = ritualGrid({ ...VIEW, height: 1125 }, at);
          return {
            ...grid,
            left: grid.left + crop.left - whole.left,
            top: grid.top + crop.top - whole.top,
          };
        },
        RITUAL_SIZE,
      );
      expect(place).toBeNull();
    }
  });

  it("is at the same place from the left and from the middle only on a 16:9 screen", () => {
    const [fromMiddle, , fromLeft] = RITUAL_PLACES;
    const leftOn = (width: number, place: typeof fromMiddle) =>
      ritualGrid({ width, height: 1080, dpr: 1 }, place).left;

    expect(leftOn(1920, fromMiddle)).toBeCloseTo(leftOn(1920, fromLeft));
    expect(leftOn(2560, fromMiddle)).toBeCloseTo(leftOn(2560, fromLeft) + 320);
  });
});
