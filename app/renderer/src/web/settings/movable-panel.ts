import { computed, type Ref, shallowRef, watch } from "vue";
import {
  type Box,
  dragTitleBar,
  layoutBox,
  NOT_MOVED,
  type Size,
  translateBy,
  wholeInView,
  withinReach,
} from "@/web/ui/drag-title-bar";

function around(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

/**
 * Lets the user drag the Settings window and the part below it, which can be missing, together. They stay where they are until Kalandra
 * restarts, and come back into view when the overlay's size changes.
 */
export function useMovablePanel(
  panel: Readonly<Ref<HTMLElement | null>>,
  below: Readonly<Ref<HTMLElement | null>>,
  view: Readonly<Ref<Size>>,
  isShown: () => boolean,
) {
  const offset = shallowRef(NOT_MOVED);
  let placedFor = view.value;

  // A hidden element has no size, so a change of the view while it is hidden waits until it shows
  watch(
    [view, isShown],
    () => {
      const { width, height } = view.value;
      if (width === placedFor.width && height === placedFor.height) return;
      if (!isShown() || !panel.value) return;
      placedFor = view.value;
      const window = layoutBox(panel.value);
      const box = below.value ? around(window, layoutBox(below.value)) : window;
      offset.value = wholeInView(offset.value, box, view.value);
    },
    { flush: "post" },
  );

  return {
    startMove(press: MouseEvent) {
      const from = offset.value;
      dragTitleBar(press, (moved) => {
        if (!panel.value) return;
        const to = { x: from.x + moved.x, y: from.y + moved.y };
        offset.value = withinReach(to, layoutBox(panel.value), view.value);
      });
    },
    translate: computed(() => translateBy(offset.value)),
  };
}
