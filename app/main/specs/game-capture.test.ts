import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { passHostConfig } from "../src/host-config";
import {
  type CaptureRequest,
  GameCapture,
  isSameFrame,
  type WindowLister,
  type PageFrame,
  PRESS_MS,
  REPEAT_MS,
  type WindowSource,
} from "../src/windowing/GameCapture";
import { GameWindow } from "../src/windowing/GameWindow";
import { FakeServer } from "./fake-server";
import { CONFIG } from "./host-config-fixture";

vi.mock("electron-overlay-window", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    OverlayController: {
      events: new EventEmitter(),
      attachByTitle: () => {},
    },
  };
});

const { OverlayController } = await import("electron-overlay-window");
const PLATFORM = process.platform;

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  onPlatform(PLATFORM);
  OverlayController.events.removeAllListeners();
});

const OVERLAY_PAGE: PageFrame = { processId: 7, routingId: 1 };

const GAME: WindowSource = { id: "window:4242:0", name: "Path of Exile 2" };

/** Stands in for the desktop: lists its windows, or fails with `failure` once `failing` is set, and keeps each list request. */
class FakeDesktop {
  windows: WindowSource[] = [
    { id: "window:100:0", name: "Kalandra" },
    GAME,
    { id: "window:300:0", name: "Path of Exile 2 - Wiki - Browser" },
  ];

  failing = false;
  failure: unknown;
  readonly requests: Array<Parameters<WindowLister["getSources"]>[0]> = [];

  getSources: WindowLister["getSources"] = async (options) => {
    this.requests.push(options);
    if (this.failing) throw this.failure;
    return this.windows;
  };
}

class FakeLogger {
  readonly lines: string[] = [];

  write(line: string) {
    this.lines.push(line);
  }
}

function overlayRequest(changes: Partial<CaptureRequest> = {}): CaptureRequest {
  return {
    frame: { ...OVERLAY_PAGE },
    videoRequested: true,
    audioRequested: false,
    ...changes,
  };
}

function createParts(pageFrame: PageFrame | null = OVERLAY_PAGE) {
  const desktop = new FakeDesktop();
  const logger = new FakeLogger();
  const game = new GameWindow();
  const overlay = { pageFrame: pageFrame ?? undefined };
  const capture = new GameCapture(logger, overlay, game, desktop);
  return { desktop, logger, game, capture };
}

function createCapture(pageFrame?: PageFrame | null) {
  const parts = createParts(pageFrame);
  parts.game.attach(undefined, "Path of Exile 2");
  parts.capture.update(true);
  return parts;
}

/** Returns a function that sends the settings of a page, with stash prices on, to the game window and the capture. */
function connectPage(game: GameWindow, capture: GameCapture) {
  const server = new FakeServer();
  passHostConfig(server, {
    overlay: {
      updateOpts: (settings) => {
        game.attach(undefined, settings.windowTitle);
      },
    },
    gameCapture: capture,
    shortcuts: { updateActions: () => {}, updateDelay: () => {} },
    gameLogWatcher: { restart: async () => {} },
    fileWriter: { restart: async () => {} },
    textReader: { update: () => {} },
    xboxControllers: { update: () => {} },
    browserLink: { update: () => {} },
    logger: new FakeLogger(),
  });
  return async (windowTitle: string) => {
    await server.emit("CLIENT->MAIN::update-host-config", {
      ...CONFIG,
      windowTitle,
      stashCapture: true,
    });
  };
}

/** Presses the hotkey, sends a request and returns the window that the handler passes to its callback. */
async function ask(
  capture: GameCapture,
  request = overlayRequest(),
): Promise<WindowSource | null> {
  vi.advanceTimersByTime(REPEAT_MS);
  capture.allowOnce();
  return await send(capture, request);
}

async function send(
  capture: GameCapture,
  request = overlayRequest(),
): Promise<WindowSource | null> {
  return await new Promise((resolve) => {
    capture.handleRequest(request, (streams) => {
      resolve(streams ? streams.video : null);
    });
  });
}

describe("GameCapture", () => {
  it("grants the overlay page the window that the overlay follows, on Windows", async () => {
    onPlatform("win32");
    const { desktop, logger, capture } = createCapture();

    expect(await ask(capture)).toEqual(GAME);
    expect(desktop.requests).toEqual([
      { types: ["window"], thumbnailSize: { width: 0, height: 0 } },
    ]);
    expect(logger.lines).toEqual([
      'info [GameCapture] Captures the window "Path of Exile 2"',
    ]);
  });

  it("uses the window title of the first settings also after settings with another title", async () => {
    onPlatform("win32");
    const { desktop, logger, game, capture } = createParts();
    const followed = { id: "window:500:0", name: "Path of Exile 2 (DX12)" };
    desktop.windows.push(followed);
    const sendSettings = connectPage(game, capture);

    await sendSettings("Path of Exile 2 (DX12)");
    expect(await ask(capture)).toEqual(followed);

    await sendSettings("Path of Exile 2");
    expect(await ask(capture)).toEqual(followed);
    expect(logger.lines).toEqual([
      'info [GameCapture] Captures the window "Path of Exile 2 (DX12)"',
    ]);
  });

  it.each(["linux", "darwin"] as const)(
    "denies a request on %s without listing the windows",
    async (platform) => {
      onPlatform(platform);
      const { desktop, logger, capture } = createCapture();

      expect(await ask(capture)).toBeNull();
      expect(desktop.requests).toEqual([]);
      expect(logger.lines).toEqual([
        "warn [GameCapture] Denied a capture: only Windows captures the game window",
      ]);
    },
  );

  it("denies while no setting that captures is on, and grants again once it is on", async () => {
    onPlatform("win32");
    const { desktop, logger, capture } = createCapture();
    capture.update(false);

    expect(await ask(capture)).toBeNull();
    expect(desktop.requests).toEqual([]);

    capture.update(true);
    expect(await ask(capture)).toEqual(GAME);
    expect(logger.lines).toEqual([
      "warn [GameCapture] Denied a capture: no setting that captures is on",
      'info [GameCapture] Captures the window "Path of Exile 2"',
    ]);
  });

  it.each([
    ["a web view in another process", { processId: 9, routingId: 1 }],
    ["another frame of the same process", { processId: 7, routingId: 2 }],
    ["a frame that is gone", null],
  ])("denies a request from %s", async (_name, frame) => {
    onPlatform("win32");
    const { desktop, logger, capture } = createCapture();

    expect(await ask(capture, overlayRequest({ frame }))).toBeNull();
    expect(desktop.requests).toEqual([]);
    expect(logger.lines).toEqual([
      "warn [GameCapture] Denied a capture: the request is not from the overlay page",
    ]);
  });

  it("denies a request while the overlay window has no page, as with --no-overlay", async () => {
    onPlatform("win32");
    const { capture } = createCapture(null);

    expect(await ask(capture)).toBeNull();
  });

  it.each([
    ["audio as well", { audioRequested: true }],
    ["no video", { videoRequested: false }],
  ])("denies a request for %s", async (_name, changes) => {
    onPlatform("win32");
    const { logger, capture } = createCapture();

    expect(await ask(capture, overlayRequest(changes))).toBeNull();
    expect(logger.lines).toEqual([
      "warn [GameCapture] Denied a capture: the request must ask for video alone",
    ]);
  });

  it("denies when no window has the title, and logs it once until something changes", async () => {
    onPlatform("win32");
    const { desktop, logger, capture } = createCapture();
    desktop.windows = desktop.windows.filter((source) => source !== GAME);

    expect(await ask(capture)).toBeNull();
    expect(await ask(capture)).toBeNull();
    desktop.windows.push(GAME);
    expect(await ask(capture)).toEqual(GAME);
    expect(await ask(capture)).toEqual(GAME);
    desktop.windows = [];
    expect(await ask(capture)).toBeNull();

    expect(logger.lines).toEqual([
      'warn [GameCapture] Found no window named "Path of Exile 2"',
      'info [GameCapture] Captures the window "Path of Exile 2"',
      'warn [GameCapture] Found no window named "Path of Exile 2"',
    ]);
  });

  it.each([
    ["an Error", new Error("Failed to get sources."), "Failed to get sources."],
    ["a string", "no access", "no access"],
  ])(
    "denies and logs the message when listing the windows fails with %s",
    async (_name, failure, message) => {
      onPlatform("win32");
      const { desktop, logger, capture } = createCapture();
      desktop.failing = true;
      desktop.failure = failure;

      expect(await ask(capture)).toBeNull();
      expect(logger.lines).toEqual([
        `error [GameCapture] Cannot list the windows: ${message}`,
      ]);
    },
  );
});

describe("allowOnce", () => {
  const DENIED = "warn [GameCapture] Denied a capture: no key press allows it";

  it("grants one capture for a press, and none without one", async () => {
    onPlatform("win32");
    const { logger, capture } = createCapture();
    expect(await send(capture)).toBeNull();
    expect(logger.lines).toEqual([DENIED]);

    expect(capture.allowOnce()).toBe(true);
    expect(await send(capture)).toEqual(GAME);
    expect(await send(capture)).toBeNull();
    expect(logger.lines.at(-1)).toBe(DENIED);
  });

  it("grants one capture for a click on a button that reads the window, and none for one on another", async () => {
    onPlatform("win32");
    const { capture } = createCapture();
    const no = { isAllowed: true, canRead: false };
    expect(capture.takeClick("hide-marks")).toEqual(no);
    expect(await send(capture)).toBeNull();

    for (const id of ["open-prices", "pricing-mode"]) {
      vi.advanceTimersByTime(REPEAT_MS);
      const yes = { isAllowed: true, canRead: true };
      expect(capture.takeClick(id)).toEqual(yes);
      expect(await send(capture)).toEqual(GAME);
      expect(await send(capture)).toBeNull();
    }
    // Too soon for another picture: the buttons of the marks work with the last one
    expect(capture.takeClick("pricing-mode")).toEqual(no);
    expect(capture.takeClick("load-next")).toEqual(no);
    expect(capture.takeClick("open-prices").isAllowed).toBe(false);
    expect(await send(capture)).toBeNull();
  });

  it("grants one capture for each hotkey that reads the window, and runs the other hotkeys without one", async () => {
    onPlatform("win32");
    const { capture } = createCapture();
    expect(capture.takeTrigger("stopwatch-reset:7")).toBe(true);
    expect(await send(capture)).toBeNull();

    for (const target of ["read-screen", "read-exchange"]) {
      vi.advanceTimersByTime(REPEAT_MS);
      expect(capture.takeTrigger(target)).toBe(true);
      expect(await send(capture)).toEqual(GAME);
      expect(await send(capture)).toBeNull();
    }
    // Held down, or the other hotkey right after it
    expect(capture.takeTrigger("read-exchange")).toBe(false);
    expect(capture.takeTrigger("read-screen")).toBe(false);
    expect(await send(capture)).toBeNull();
    expect(capture.takeTrigger("stopwatch-reset:7")).toBe(true);
  });

  it("grants nothing a while after the press", async () => {
    onPlatform("win32");
    const { capture } = createCapture();
    capture.allowOnce();
    vi.advanceTimersByTime(PRESS_MS + 1);

    expect(await send(capture)).toBeNull();
  });

  it("counts a key held down as one press", async () => {
    onPlatform("win32");
    const { capture } = createCapture();
    expect(capture.allowOnce()).toBe(true);
    expect(await send(capture)).toEqual(GAME);

    // Windows repeats a held key after up to a second, and then up to 30 times a second
    vi.advanceTimersByTime(1000);
    for (let i = 0; i < 100; i++) {
      expect(capture.allowOnce()).toBe(false);
      vi.advanceTimersByTime(33);
    }
    expect(await send(capture)).toBeNull();

    vi.advanceTimersByTime(REPEAT_MS);
    expect(capture.allowOnce()).toBe(true);
    expect(await send(capture)).toEqual(GAME);
  });
});

describe("isSameFrame", () => {
  it("compares the process and the routing number of two frames", () => {
    expect(isSameFrame({ processId: 7, routingId: 1 }, OVERLAY_PAGE)).toBe(
      true,
    );
    expect(isSameFrame({ processId: 7, routingId: 3 }, OVERLAY_PAGE)).toBe(
      false,
    );
    expect(isSameFrame({ processId: 8, routingId: 1 }, OVERLAY_PAGE)).toBe(
      false,
    );
    expect(isSameFrame(null, OVERLAY_PAGE)).toBe(false);
    expect(isSameFrame(OVERLAY_PAGE, undefined)).toBe(false);
  });
});
