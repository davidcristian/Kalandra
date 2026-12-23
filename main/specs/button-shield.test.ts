import type { Rectangle } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "../src/RemoteLogger";
import { ButtonShield } from "../src/windowing/ButtonShield";
import { FakeServer } from "./fake-server";

/** Stands in for the windows that Electron creates. */
const { FakeWindow } = vi.hoisted(() => {
  class FakeWindow {
    static all: FakeWindow[] = [];
    static loadFailure: Error | null = null;
    bounds: Rectangle | null = null;
    isShown = false;
    level = "";

    constructor(readonly options: { focusable?: boolean; show?: boolean }) {
      FakeWindow.all.push(this);
    }

    page = "";

    loadURL = async (url: string) => {
      this.page = decodeURIComponent(url);
      if (FakeWindow.loadFailure) throw FakeWindow.loadFailure;
    };

    setBounds = (bounds: Rectangle) => (this.bounds = bounds);
    isVisible = () => this.isShown;
    showInactive = () => (this.isShown = true);
    hide = () => (this.isShown = false);
    setAlwaysOnTop = (_on: boolean, level: string) => (this.level = level);
  }
  return { FakeWindow };
});
vi.mock("electron", () => ({ BrowserWindow: FakeWindow }));

const PLATFORM = process.platform;
const TOP: Rectangle = { x: 10, y: 20, width: 60, height: 30 };
const LOWER: Rectangle = { x: 10, y: 70, width: 60, height: 30 };
let logger: Logger;
let shield: ButtonShield;

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

const shownBounds = () =>
  FakeWindow.all.filter((window) => window.isShown).map(({ bounds }) => bounds);

beforeEach(() => {
  onPlatform("win32");
  FakeWindow.all = [];
  FakeWindow.loadFailure = null;
  logger = new Logger(new FakeServer());
  shield = new ButtonShield(logger);
});

afterEach(() => {
  onPlatform(PLATFORM);
});

describe("ButtonShield", () => {
  it("covers each area with a window over the game that cannot take the focus", () => {
    shield.cover([TOP, LOWER]);

    expect(shownBounds()).toEqual([TOP, LOWER]);
    for (const { options, level, page } of FakeWindow.all) {
      expect(page).toContain("cursor:pointer");
      expect(options).toMatchObject({ focusable: false, show: false });
      expect(level).toBe("screen-saver");
    }
  });

  it("uses its windows again, and hides those without an area", () => {
    shield.cover([TOP, LOWER]);
    shield.cover([LOWER]);
    expect(shownBounds()).toEqual([LOWER]);
    shield.cover([]);
    expect(shownBounds()).toEqual([]);
    shield.cover([TOP, LOWER]);

    expect(shownBounds()).toEqual([TOP, LOWER]);
    expect(FakeWindow.all).toHaveLength(2);
  });

  it("creates no window before there is a button, and none outside Windows", () => {
    shield.cover([]);
    onPlatform("linux");
    shield.cover([TOP]);

    expect(FakeWindow.all).toEqual([]);
  });

  it("logs a page that does not load", async () => {
    FakeWindow.loadFailure = new Error("ERR_FAILED");
    shield.cover([TOP]);
    await new Promise((resolve) => setImmediate(resolve));

    expect(logger.history).toContain("Cannot load its page: ERR_FAILED");
  });
});
