import type { Rectangle } from "electron";
import { OverlayController } from "electron-overlay-window";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "../src/RemoteLogger";
import { Shortcuts } from "../src/shortcuts/Shortcuts";
import { GameWindow } from "../src/windowing/GameWindow";
import { electronOverlayHost } from "../src/windowing/overlay-host";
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

// It would call Windows for a window that is not real
vi.mock("../src/windowing/taskbar-flag", () => ({
  showTaskbarBeside: async () => {},
}));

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
    const shortcuts = new Shortcuts(logger, overlay, game, server);
    shortcuts.updateActions({
      shortcuts: [
        {
          shortcut: "Ctrl + D",
          action: { type: "copy-item", target: "price-check" },
        },
      ],
      controllerActions: [],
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

  // Windows gives a minimized window 0 x 0 at -32000, -32000; the size can be read just before it is minimized
  it.each([
    ["without a size", { x: 100, y: 100, width: 0, height: 0 }],
    ["minimized", { x: -32000, y: -32000, width: 0, height: 0 }],
    ["being minimized", { x: -32000, y: -32000, width: 5120, height: 2160 }],
  ])(
    "stays in place while the game window is %s, and covers it again after that",
    (_, bounds) => {
      const target = showGame(5120, 2160, 1.5);
      const overlay = createOverlay();
      placeOverlay();
      const placed = desktop.overlay.pixels;

      OverlayController.targetBounds = bounds;
      overlay.coverGame();
      desktop.screen.emit("display-metrics-changed");
      vi.advanceTimersByTime(1000);
      expect(desktop.overlay.pixels).toBe(placed);
      expect(server.logEntries()).toEqual([]);

      OverlayController.targetBounds = target;
      scaleOverlay(1.5);
      vi.advanceTimersByTime(100);
      expectOverGame(target);
    },
  );

  describe("when the system does not give the overlay the size of the game", () => {
    let overlay: OverlayWindow;

    // Each correction calls setBounds() twice
    const corrections = () => desktop.overlay.placements / 2;

    beforeEach(() => {
      showGame(5120, 2160, 1);
      overlay = createOverlay();
      desktop.overlay.maxWidth = 3840;
      scaleOverlay(1);
      vi.advanceTimersByTime(10_000);
    });

    it("tries once and logs it once", () => {
      expect(corrections()).toBe(1);
      expect(server.logEntries()).toEqual([
        expect.stringContaining(
          "warn [Overlay] Cannot move the overlay over the game window at 5120 x 2160 at 0, 0 pixels, display scale 1: it stays 3840 x 2160 at 0, 0 DIPs\n",
        ),
      ]);
    });

    it.each([
      [
        "a price check",
        () => {
          overlay.coverGame();
        },
      ],
      [
        "a change of the display",
        () => desktop.screen.emit("display-metrics-changed"),
      ],
    ])("tries once more after %s, without a second log line", (_, reason) => {
      reason();
      vi.advanceTimersByTime(10_000);

      expect(corrections()).toBe(2);
      expect(server.logEntries()).toHaveLength(1);
    });

    it("covers the game window once that moves and the size fits", () => {
      const target = { x: 100, y: 0, width: 3000, height: 2000 };
      OverlayController.targetBounds = target;
      scaleOverlay(1);
      vi.advanceTimersByTime(10_000);

      expect(desktop.overlay.pixels).toEqual(target);
      expect(corrections()).toBe(2);
    });
  });

  it("stops after 3 corrections when something moves the overlay away each time", () => {
    const target = showGame(5120, 2160, 1);
    const overlay = createOverlay();
    placeOverlay();
    const away = { x: 0, y: 0, width: 900, height: 700 };
    desktop.overlay.placements = 0;
    desktop.overlay.on("resize", () => {
      if (desktop.overlay.pixels.width !== target.width) return;
      setTimeout(() => {
        desktop.overlay.resizeTo(away);
      }, 50);
    });

    desktop.overlay.resizeTo(away);
    vi.advanceTimersByTime(10_000);
    expect(desktop.overlay.placements).toBe(6);
    expect(server.logEntries()).toHaveLength(3);

    overlay.coverGame();
    expect(desktop.overlay.pixels).toEqual(target);
  });

  it.each<[NodeJS.Platform, number]>([
    ["linux", 1],
    ["darwin", 2],
  ])("leaves the place to the library on %s at scale %d", (platform, scale) => {
    onPlatform(platform);
    showGame(5120, 2160, scale);
    const overlay = createOverlay();

    scaleOverlay(1.5);
    overlay.coverGame();
    vi.advanceTimersByTime(1000);

    expect(desktop.overlay.pixels).toMatchObject({ width: 1200, height: 900 });
  });
});

describe("the overlay's place on Linux, where the library gives the pixels of the game as DIPs", () => {
  const placeAsDips = () => {
    desktop.overlay.setBounds(OverlayController.targetBounds);
  };

  beforeEach(() => {
    onPlatform("linux");
  });

  it.each([
    [3840, 2160, 2],
    [3840, 2160, 1.5],
    [2560, 1440, 1.25],
  ])(
    "covers a game window of %d x %d pixels at scale %d",
    (width, height, scale) => {
      const target = showGame(width, height, scale);
      createOverlay();
      placeAsDips();
      expect(desktop.overlay.pixels.width).toBe(width * scale);

      vi.advanceTimersByTime(100);

      expectOverGame(target);
    },
  );

  it("covers a game window that does not start at the edge, on the second display", () => {
    const target = { x: 2660, y: 50, width: 3000, height: 2000 };
    desktop.screen.displays = [
      {
        pixels: { x: 0, y: 0, width: 2560, height: 1440 },
        dips: { x: 0, y: 0 },
        scale: 2,
      },
      {
        pixels: { x: 2560, y: 0, width: 3840, height: 2160 },
        dips: { x: 1280, y: 0 },
        scale: 2,
      },
    ];
    OverlayController.targetBounds = target;
    createOverlay();
    placeAsDips();

    vi.advanceTimersByTime(100);

    expectOverGame(target);
  });
});

describe("the overlay's place in native Wayland, where the host gives the bounds of the game in DIPs", () => {
  it("leaves the place to the host at scale 2", () => {
    onPlatform("linux");
    showGame(3840, 2160, 2);
    const inDips = { x: 0, y: 0, width: 1920, height: 1080 };
    const host = {
      ...electronOverlayHost(),
      targetBounds: inDips,
      usesLogicalCoords: true,
    };
    game = new GameWindow(host);
    const overlay = new OverlayWindow(server, new Logger(server), game, host);

    desktop.overlay.setBounds(inDips);
    vi.advanceTimersByTime(100);
    overlay.coverGame();

    expect(desktop.overlay.getBounds()).toEqual(inDips);
  });
});
