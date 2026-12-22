import type { Rectangle } from "electron";
import { OverlayController } from "electron-overlay-window";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameConfig } from "../src/host-files/GameConfig";
import { Logger } from "../src/RemoteLogger";
import { Shortcuts } from "../src/shortcuts/Shortcuts";
import { GameWindow } from "../src/windowing/GameWindow";
import { OverlayWindow } from "../src/windowing/OverlayWindow";
import type { FakePlacedWindow, FakeScreen } from "./fake-displays";
import { globalShortcut } from "./fake-global-shortcut";
import { hook } from "./fake-hook";
import { FakeServer } from "./fake-server";

const created = vi.hoisted(() => ({
  screens: [] as FakeScreen[],
  overlays: [] as FakePlacedWindow[],
}));
// The one screen, and the overlay window that main created last
const desktop = {
  get screen() {
    return created.screens[0];
  },
  get overlay() {
    return created.overlays[created.overlays.length - 1];
  },
};

vi.mock("electron", async () => {
  const os = await import("node:os");
  const { FakePlacedWindow, FakeScreen } = await import("./fake-displays");
  const { globalShortcut } = await import("./fake-global-shortcut");
  const screen = new FakeScreen();
  created.screens.push(screen);
  return {
    app: { getPath: () => os.tmpdir() },
    BrowserWindow: class extends FakePlacedWindow {
      constructor() {
        super(screen);
        created.overlays.push(this);
      }
    },
    Menu: { buildFromTemplate: () => [] },
    clipboard: { readText: async () => "", writeText: async () => {} },
    globalShortcut,
    screen,
  };
});

vi.mock("uiohook-napi", async () => {
  const { hook, Key } = await import("./fake-hook");
  return { uIOhook: hook, UiohookKey: Key };
});

vi.mock("electron-overlay-window", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    OVERLAY_WINDOW_OPTS: {},
    OverlayController: { events: new EventEmitter(), targetBounds: {} },
  };
});

const PLATFORM = process.platform;
let server: FakeServer;
let game: GameWindow;

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

/** Puts one display at the origin, with the game window over all of it. */
function showGame(width: number, height: number, scale: number): Rectangle {
  const pixels = { x: 0, y: 0, width, height };
  desktop.screen.displays = [{ pixels, dips: { x: 0, y: 0 }, scale }];
  OverlayController.targetBounds = pixels;
  return pixels;
}

function createOverlay(): OverlayWindow {
  return new OverlayWindow(server, new Logger(server), game);
}

/** Places the overlay as `electron-overlay-window` does when the game window attaches or moves. */
function placeOverlay() {
  const { overlay, screen } = desktop;
  for (let call = 0; call < 2; call++) {
    overlay.setBounds(
      screen.screenToDipRect(overlay, OverlayController.targetBounds),
    );
  }
}

/** Multiplies the overlay's size, as Windows does with a window whose display gets another scale. */
function scaleOverlay(factor: number) {
  const { overlay } = desktop;
  const { x, y, width, height } = overlay.pixels;
  overlay.resizeTo({ x, y, width: width * factor, height: height * factor });
}

/** Expects the overlay over the game window, but for the pixels that rounding to DIPs adds. */
function expectOverGame(target: Rectangle) {
  const { pixels } = desktop.overlay;
  const { scale } = desktop.screen.displayOf(target);
  for (const side of ["x", "y", "width", "height"] as const) {
    expect(Math.abs(pixels[side] - target[side])).toBeLessThanOrEqual(
      2 * scale,
    );
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubEnv("STATIC", "icons");
  onPlatform("win32");
  server = new FakeServer();
  game = new GameWindow();
});

afterEach(() => {
  desktop.screen.removeAllListeners();
  OverlayController.events.removeAllListeners();
  globalShortcut.unregisterAll();
  hook.reset();
  onPlatform(PLATFORM);
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("the overlay's place on Windows", () => {
  it.each([
    [5120, 2160, 1.25],
    [5120, 2160, 1.5],
    [5120, 2160, 2],
    [3840, 2160, 1.5],
  ])(
    "covers the %d x %d game window again after its display changes to scale %d",
    (width, height, scale) => {
      const target = showGame(width, height, 1);
      createOverlay();
      placeOverlay();

      desktop.screen.displays[0].scale = scale;
      scaleOverlay(scale);
      desktop.screen.emit("display-metrics-changed");
      vi.advanceTimersByTime(100);

      expectOverGame(target);
    },
  );

  it.each([
    [2560, 1440, 1],
    [5120, 2160, 1],
    [5120, 2160, 1.75],
    [3840, 2160, 1.5],
  ])(
    "stays where the library put it over a %d x %d game window at scale %d",
    (width, height, scale) => {
      showGame(width, height, scale);
      const overlay = createOverlay();
      placeOverlay();
      const placed = desktop.overlay.pixels;

      overlay.coverGame();
      vi.advanceTimersByTime(1000);

      expect(desktop.overlay.pixels).toBe(placed);
      expect(server.logEntries()).toEqual([]);
    },
  );

  it("covers the game window again after a drag of the overlay's edge, and logs both places", () => {
    const target = showGame(5120, 2160, 1);
    createOverlay();
    placeOverlay();

    desktop.overlay.resizeTo({ x: 0, y: 0, width: 900, height: 2160 });
    vi.advanceTimersByTime(99);
    expect(desktop.overlay.pixels.width).toBe(900);
    vi.advanceTimersByTime(1);

    expect(desktop.overlay.pixels).toEqual(target);
    expect(server.logEntries()).toEqual([
      expect.stringContaining(
        "warn [Overlay] Moved the overlay from 900 x 2160 at 0, 0 to 5120 x 2160 at 0, 0 DIPs, over the game window at 5120 x 2160 at 0, 0 pixels, display scale 1\n",
      ),
    ]);
  });

  it("returns from a display with another scale to the display of the game window", () => {
    const target = { x: 2560, y: 0, width: 5120, height: 2160 };
    desktop.screen.displays = [
      {
        pixels: { x: 0, y: 0, width: 2560, height: 1440 },
        dips: { x: 0, y: 0 },
        scale: 1,
      },
      { pixels: target, dips: { x: 2560, y: 0 }, scale: 1.5 },
    ];
    OverlayController.targetBounds = target;
    createOverlay();

    desktop.overlay.resizeTo({ x: 0, y: 0, width: 2560, height: 1440 });
    vi.advanceTimersByTime(100);

    expectOverGame(target);
  });

  it("covers the game window before a price check reads the item", async () => {
    const target = showGame(5120, 2160, 1.5);
    const logger = new Logger(server);
    const overlay = createOverlay();
    const shortcuts = new Shortcuts(
      logger,
      overlay,
      game,
      new GameConfig(logger),
      server,
    );
    shortcuts.updateActions({
      shortcuts: [
        {
          shortcut: "Ctrl + D",
          action: { type: "copy-item", target: "price-check" },
        },
      ],
      stashScroll: false,
      logKeys: false,
      restoreClipboard: false,
    });
    game.isActive = true;
    await new Promise((resolve) => setImmediate(resolve));
    // Without an event, as when Windows moved the overlay before main listened
    desktop.overlay.pixels = { x: 0, y: 0, width: 7680, height: 3240 };

    globalShortcut.registered.get("Ctrl+D")?.();

    expectOverGame(target);
  });

  it("stays in place until the game window has a size", () => {
    showGame(5120, 2160, 1);
    OverlayController.targetBounds = { x: 0, y: 0, width: 0, height: 0 };
    createOverlay().coverGame();

    expect(desktop.overlay.pixels).toMatchObject({ width: 800, height: 600 });
  });

  it("leaves the place to the library outside Windows", () => {
    onPlatform("linux");
    showGame(5120, 2160, 1);
    const overlay = createOverlay();

    scaleOverlay(1.5);
    overlay.coverGame();
    vi.advanceTimersByTime(1000);

    expect(desktop.overlay.pixels).toMatchObject({ width: 1200, height: 900 });
  });
});
