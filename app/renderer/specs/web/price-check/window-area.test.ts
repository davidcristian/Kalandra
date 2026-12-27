import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  effectScope,
  type EffectScope,
  nextTick,
  ref,
  shallowRef,
} from "vue";
import type { IpcEvent, IpcEventPayload } from "@ipc/types";
import { present } from "@specs/present";
import { setupTests } from "@specs/vitest.setup";
import { Host } from "@/web/background/IPC";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import { priceWindowArea, useWindowArea } from "@/web/price-check/window-area";

// OverlayWindow.vue sets the game's panel to this share of the window's height
const PANEL = 986 / 1600;

describe("priceWindowArea", () => {
  // Game windows in pixels with the display's scale, and the font size of the settings
  it.each([
    [2560, 1440, 1, 16],
    [2560, 1440, 1, 40],
    [2560, 1440, 2, 40],
    [3840, 2160, 1.5, 16],
    [5120, 2160, 1, 16],
    [5120, 2160, 1.25, 16],
    [5120, 2160, 1.5, 16],
    [5120, 2160, 2, 16],
    [5120, 2160, 2, 40],
    [1280, 1024, 1.5, 16],
    [800, 600, 2, 16],
  ])(
    "keeps the window inside a %d x %d overlay at scale %d and font size %d",
    (pixelWidth, pixelHeight, scale, fontSize) => {
      const overlay = { left: -500, width: pixelWidth / scale };
      const panel = (pixelHeight / scale) * PANEL;
      const right = overlay.left + overlay.width;

      const stash = priceWindowArea(overlay, panel, fontSize, overlay.left);
      const inventory = priceWindowArea(overlay, panel, fontSize, right);

      expect([stash.side, inventory.side]).toEqual(["stash", "inventory"]);
      for (const { left, width, gap } of [stash, inventory]) {
        expect(left).toBeGreaterThanOrEqual(overlay.left);
        expect(left + width).toBeLessThanOrEqual(right + 1e-6);
        expect(gap).toBeGreaterThanOrEqual(0);
      }
    },
  );

  it("leaves the game's panel uncovered at 2560 x 1440", () => {
    const overlay = { left: 0, width: 2560 };

    const stash = priceWindowArea(overlay, 887.4, 16, 1280);
    const inventory = priceWindowArea(overlay, 887.4, 16, 1281);

    expect(stash).toEqual({
      side: "stash",
      gap: 887.4,
      left: 887.4,
      width: 460,
    });
    expect(inventory).toMatchObject({
      side: "inventory",
      gap: 887.4,
      width: 460,
    });
    expect(inventory.left).toBeCloseTo(2560 - 887.4 - 460);
  });

  it("covers a part of the panel when both do not fit, and shrinks to an overlay that is narrower than itself", () => {
    expect(priceWindowArea({ left: 0, width: 800 }, 370, 16, 0)).toMatchObject({
      gap: 340,
      left: 340,
      width: 460,
    });
    expect(priceWindowArea({ left: 0, width: 400 }, 370, 16, 0)).toMatchObject({
      gap: 0,
      left: 0,
      width: 400,
    });
  });
});

describe("useWindowArea", () => {
  let sent: Array<IpcEventPayload<"OVERLAY->MAIN::track-area">>;
  let scope: EffectScope;
  const size = ref({ width: 2560, height: 1440 });
  const active = ref(false);
  const isLocked = shallowRef(false);
  const press = shallowRef({ x: 1300, y: 500 });
  const config = ref<Pick<PriceCheckWidget, "hotkeyHold" | "wmWants">>({
    hotkeyHold: "Ctrl",
    wmWants: "show",
  });

  beforeEach(() => {
    setupTests({ fontSize: 16 });
    size.value = { width: 2560, height: 1440 };
    active.value = false;
    isLocked.value = false;
    press.value = { x: 1300, y: 500 };
    config.value = { hotkeyHold: "Ctrl", wmWants: "show" };
    vi.stubGlobal("window", { screenX: 0, screenY: 0, devicePixelRatio: 1.5 });
    sent = [];
    vi.mocked(Host.sendEvent).mockImplementation((event: IpcEvent) => {
      if (event.name === "OVERLAY->MAIN::track-area") sent.push(event.payload);
    });
    scope = effectScope();
  });

  afterEach(() => {
    scope.stop();
    vi.unstubAllGlobals();
  });

  function windowArea() {
    const wm = {
      size,
      active,
      poePanelWidth: computed(() => size.value.height * PANEL),
    };
    return present(
      scope.run(() => useWindowArea(() => config.value, wm, press, isLocked)),
    );
  }

  it("sends main the area where the window is drawn", () => {
    const { area, trackArea } = windowArea();

    trackArea({ x: 1300, y: 500 });

    expect(sent).toEqual([
      {
        holdKey: "Ctrl",
        closeThreshold: 40,
        from: { x: 1300, y: 500 },
        area: { x: area.value.left, y: 0, width: 460, height: 1440 },
        dpr: 1.5,
      },
    ]);
  });

  it("picks the side again and sends the new area when the overlay gets its size after the press", async () => {
    const { area } = windowArea();
    expect(area.value.side).toBe("inventory");

    size.value = { width: 3414, height: 1440 };
    await nextTick();

    expect(area.value.side).toBe("stash");
    expect(sent.map((payload) => payload.area.x)).toEqual([area.value.left]);
  });

  it.each([
    ["the window is hidden", () => (config.value.wmWants = "hide")],
    ["the overlay is active", () => (active.value = true)],
    ["the window opened without auto-hide", () => (isLocked.value = true)],
  ])("sends no area for a new size while %s", async (_, change) => {
    windowArea();
    change();

    size.value = { width: 3414, height: 1440 };
    await nextTick();

    expect(sent).toEqual([]);
  });

  it("sends main the area where the user moved the window to, for the side it was moved on", () => {
    const { area, offset, placeFor, trackArea } = windowArea();
    const usual = area.value.left;
    offset.value = { x: -200, y: 150 };

    placeFor({ x: 2000, y: 500 });
    trackArea({ x: 2000, y: 500 });
    expect(sent.at(-1)?.area).toEqual({
      x: usual - 200,
      y: 150,
      width: 460,
      height: 1290,
    });

    placeFor({ x: 300, y: 500 });
    trackArea({ x: 300, y: 500 });
    expect(sent.at(-1)?.area).toMatchObject({ y: 0, height: 1440 });
  });

  it("opens at the usual place for an item under the place the user moved the window to", () => {
    const { offset, placeFor, trackArea } = windowArea();
    offset.value = { x: 700, y: 150 };
    const isUsualFor = (press: { x: number; y: number }) => {
      placeFor(press);
      trackArea(press);
      return offset.value.x === 0 && sent.at(-1)?.area.y === 0;
    };

    expect(isUsualFor({ x: 2100, y: 500 })).toBe(true);
    expect(isUsualFor({ x: 2100, y: 100 })).toBe(false);
    expect(isUsualFor({ x: 1500, y: 500 })).toBe(false);
  });

  it("puts the window back at its usual place when the overlay's size changes", async () => {
    const { offset } = windowArea();
    offset.value = { x: -200, y: 150 };

    size.value = { width: 2560, height: 1440 };
    await nextTick();
    expect(offset.value).toEqual({ x: -200, y: 150 });

    size.value = { width: 1920, height: 1080 };
    await nextTick();
    expect(offset.value).toEqual({ x: 0, y: 0 });
    expect(sent.at(-1)?.area).toMatchObject({ y: 0, height: 1080 });
  });
});
