import { computed, type Ref, shallowReactive, shallowRef, watch } from "vue";
import { Host } from "@/web/background/IPC";
import { AppConfig } from "@/web/Config";
import { NOT_MOVED, type Point } from "@/web/ui/drag-title-bar";
import type { PriceCheckWidget, WidgetManager } from "../overlay/interfaces";

/** The width of the price check window in rem, as the template of PriceCheckWindow.vue sets it. */
const WINDOW_REM = 28.75;

/** Where the price check window is, in CSS pixels. */
export interface PriceWindowArea {
  /** The side of the game window with the panel that holds the item. */
  side: "stash" | "inventory";
  /** The space between that side and the price check window, which leaves the game's panel uncovered. */
  gap: number;
  /** The left edge of the price check window on the screen. */
  left: number;
  width: number;
}

/**
 * Returns where the price check window is for an item at `pressX` on the screen: beside the game's panel, or over a
 * part of the panel when the overlay is too narrow for both, so the window stays inside the overlay.
 */
export function priceWindowArea(
  overlay: { left: number; width: number },
  panelWidth: number,
  fontSize: number,
  pressX: number,
): PriceWindowArea {
  const width = Math.min(WINDOW_REM * fontSize, overlay.width);
  const gap = Math.min(panelWidth, overlay.width - width);
  const side =
    pressX - overlay.left > overlay.width / 2 ? "inventory" : "stash";
  return {
    side,
    gap,
    left:
      side === "inventory"
        ? overlay.left + overlay.width - gap - width
        : overlay.left + gap,
    width,
  };
}

/**
 * Returns the area of the price check window for the last key press, and a function that sends the area for a new
 * press to main, which follows the cursor in it. The area is sent again when the overlay's size changes. `offset` is
 * how far the user moved the window from its usual place, for each side, until Kalandra restarts or the size changes.
 */
export function useWindowArea(
  config: () => Pick<PriceCheckWidget, "hotkeyHold" | "wmWants">,
  wm: Pick<WidgetManager, "size" | "active" | "poePanelWidth">,
  pressPosition: Readonly<Ref<{ x: number; y: number }>>,
  isLocked: Readonly<Ref<boolean>>,
) {
  const areaFor = (pressX: number) =>
    priceWindowArea(
      { left: window.screenX, width: wm.size.value.width },
      wm.poePanelWidth.value,
      AppConfig().fontSize,
      pressX,
    );

  const moved = shallowReactive({ stash: NOT_MOVED, inventory: NOT_MOVED });
  const isAtUsualPlace = shallowRef(false);
  const area = computed(() => areaFor(pressPosition.value.x));
  const offset = computed<Point>({
    get: () => (isAtUsualPlace.value ? NOT_MOVED : moved[area.value.side]),
    set(value) {
      isAtUsualPlace.value = false;
      moved[area.value.side] = value;
    },
  });

  /** Uses the window's usual place for this press when the user moved the window to where the item is. */
  function placeFor({ x, y }: Point) {
    const { side, left, width } = areaFor(x);
    const start = left + moved[side].x;
    const isOverItem =
      x >= start && x <= start + width && y >= window.screenY + moved[side].y;
    isAtUsualPlace.value = isOverItem;
  }

  function trackArea(position: { x: number; y: number }) {
    const { side, left, width } = areaFor(position.x);
    const { x, y } = isAtUsualPlace.value ? NOT_MOVED : moved[side];
    Host.sendEvent({
      name: "OVERLAY->MAIN::track-area",
      payload: {
        holdKey: config().hotkeyHold,
        closeThreshold: 2.5 * AppConfig().fontSize,
        from: position,
        area: {
          x: left + x,
          y: window.screenY + y,
          width,
          height: wm.size.value.height - y,
        },
        dpr: window.devicePixelRatio,
      },
    });
  }

  // A hidden page gets its new size only once main shows the overlay, which is after the key press
  watch(wm.size, (size, before) => {
    if (size.width !== before.width || size.height !== before.height) {
      moved.stash = NOT_MOVED;
      moved.inventory = NOT_MOVED;
    }
    const isOpen = config().wmWants === "show" && !wm.active.value;
    if (Host.isElectron && isOpen && !isLocked.value) {
      trackArea(pressPosition.value);
    }
  });

  return {
    area,
    offset,
    placeFor,
    trackArea,
  };
}
