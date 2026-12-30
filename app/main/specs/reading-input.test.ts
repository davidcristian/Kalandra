import { EventEmitter } from "node:events";
import type { Rectangle } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShownReading } from "../../ipc/screen-reading";
import { ReadingInput } from "../src/windowing/ReadingInput";
import { hook, Key } from "./fake-hook";
import { FakeServer } from "./fake-server";

/** The scale of the display on Linux. */
const linux = vi.hoisted(() => ({ scale: 1 }));
// A display at 150% scale on Windows: Electron's screen methods multiply page coordinates by 1.5
vi.mock("electron", () => ({
  screen: {
    dipToScreenPoint: ({ x, y }: { x: number; y: number }) => ({
      x: x * linux.scale,
      y: y * linux.scale,
    }),
    getDisplayNearestPoint: () => ({ scaleFactor: linux.scale }),
    dipToScreenRect: (
      _window: null,
      r: { x: number; y: number; width: number; height: number },
    ) => ({
      x: r.x * 1.5,
      y: r.y * 1.5,
      width: r.width * 1.5,
      height: r.height * 1.5,
    }),
  },
}));

vi.mock("uiohook-napi", async () => {
  const { hook, Key } = await import("./fake-hook");
  return { uIOhook: hook, UiohookKey: Key };
});

class FakeGame extends EventEmitter<{ "active-change": [boolean] }> {
  isActive = true;

  setActive(isActive: boolean) {
    this.isActive = isActive;
    this.emit("active-change", isActive);
  }
}

// The button is (420, 150) to (480, 190)
const PANEL: ShownReading = {
  closeOnClick: true,
  buttons: [{ id: "gem", x: 420, y: 150, width: 60.4, height: 39.6 }],
  closeOnWheel: "any",
};
const STASH: ShownReading = {
  closeOnClick: false,
  buttons: [],
  closeOnWheel: "ctrl",
};
const PLATFORM = process.platform;

let server: FakeServer;
let game: FakeGame;
let covered: Rectangle[];
let allowed: boolean;
let canRead: boolean;

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

const show = async (shown: ShownReading | null) => {
  await server.emit("OVERLAY->MAIN::reading-shown", shown);
};

/** What main told the page since the last call. */
const told = () =>
  server.sent
    .splice(0)
    .map((event) =>
      event.name === "MAIN->OVERLAY::reading-button"
        ? `button ${event.payload.id}`
        : event.name === "MAIN->OVERLAY::close-reading"
          ? CLOSE
          : event.name,
    );
const CLOSE = "close";

beforeEach(() => {
  onPlatform("linux");
  linux.scale = 1;
  server = new FakeServer();
  game = new FakeGame();
  covered = [];
  allowed = true;
  canRead = false;
  // eslint-disable-next-line no-new -- the instance listens to the page's messages from its constructor
  new ReadingInput(
    server,
    game,
    {
      cover: (areas) => {
        covered = areas;
      },
    },
    () => ({ isAllowed: allowed, canRead }),
  );
});

afterEach(() => {
  hook.reset();
  onPlatform(PLATFORM);
});

describe("ReadingInput", () => {
  it("closes the prices at any click but a left one on a button", async () => {
    await show(PANEL);
    for (const [x, y, button] of [
      [200, 300, 1],
      [1900, 1000, 1],
      [419, 170, 1],
      [200, 300, 2],
      [450, 170, 2],
    ]) {
      hook.down(x, y, button);
      expect(told()).toEqual([CLOSE]);
    }

    hook.down(450, 170);
    expect(told()).toEqual([]);
    hook.up(451, 171, 2);
    hook.up(451, 171);
    expect(told()).toEqual(["button gem"]);
    hook.up(451, 171);
    hook.down(450, 170);
    hook.up(200, 300);
    expect(told()).toEqual([]);
  });

  it("gives the page no click that is not allowed", async () => {
    allowed = false;
    await show(PANEL);
    hook.down(450, 170);
    hook.up(450, 170);
    expect(told()).toEqual([]);
  });

  it("tells the page whether the click allows a picture", async () => {
    await show(PANEL);
    for (canRead of [true, false]) {
      hook.down(450, 170);
      hook.up(450, 170);
      expect(server.sent.splice(0)).toEqual([
        {
          name: "MAIN->OVERLAY::reading-button",
          payload: { id: "gem", canRead },
        },
      ]);
    }
  });

  it("compares the mouse with the areas in screen pixels on Windows", async () => {
    onPlatform("win32");
    await show(PANEL);
    hook.down(640, 230);
    hook.up(640, 230);
    expect(told()).toEqual(["button gem"]);
    hook.down(450, 170);
    expect(told()).toEqual([CLOSE]);
  });

  it("compares the mouse with the areas in screen pixels at another scale on Linux", async () => {
    linux.scale = 2;
    await show(PANEL);
    // The end of the button, which is (840, 300) to (960, 380) in pixels
    hook.down(955, 375);
    hook.up(955, 375);
    expect(told()).toEqual(["button gem"]);
    hook.down(450, 170);
    expect(told()).toEqual([CLOSE]);
  });

  it("closes the prices at each turn of the wheel, and the stash marks only at one with Ctrl", async () => {
    await show(PANEL);
    hook.wheel(200, 200, 1);
    expect(told()).toEqual([CLOSE]);

    await show(STASH);
    hook.wheel(200, 200, 1);
    hook.down(900, 900);
    expect(told()).toEqual([]);
    hook.wheel(200, 200, 1, { ctrlKey: true });
    expect(told()).toEqual([CLOSE]);
  });

  it("closes at Escape and at no other key", async () => {
    await show(STASH);
    hook.press(Key.D);
    expect(told()).toEqual([]);
    hook.press(Key.Escape);
    expect(told()).toEqual([CLOSE]);

    await show({ closeOnClick: false, buttons: [], closeOnWheel: "never" });
    hook.wheel(200, 200, 1, { ctrlKey: true });
    hook.down(900, 900);
    expect(told()).toEqual([]);
    hook.press(Key.Escape);
    expect(told()).toEqual([CLOSE]);
  });

  it("listens to nothing while nothing is shown, and once however often the page sends what it shows", async () => {
    const listeners = () =>
      ["mousedown", "mouseup", "wheel", "keydown"].map((name) =>
        hook.listenerCount(name),
      );
    expect(listeners()).toEqual([0, 0, 0, 0]);
    await show(PANEL);
    await show(STASH);
    expect(listeners()).toEqual([1, 1, 1, 1]);

    await show(null);
    expect(listeners()).toEqual([0, 0, 0, 0]);
  });

  it("covers the buttons while the game is active, and follows no input while it is not", async () => {
    await show(PANEL);
    expect(covered).toEqual([{ x: 420, y: 150, width: 60, height: 40 }]);

    game.setActive(false);
    expect(covered).toEqual([]);
    hook.down(450, 170);
    hook.wheel(200, 200, 1);
    hook.press(Key.Escape);
    expect(told()).toEqual([]);

    game.setActive(true);
    expect(covered).toHaveLength(1);
    await show(null);
    expect(covered).toEqual([]);
  });
});
