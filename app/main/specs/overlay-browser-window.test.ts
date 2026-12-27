import { OverlayController } from "electron-overlay-window";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OverlayBrowserWindow } from "../src/windowing/OverlayBrowserWindow";

// Stands in for Windows: whether the window is open, what the user sees of it and whether clicks pass through it
const desktop = vi.hoisted(() => ({
  open: false,
  opacity: 1,
  clicksPass: false,
  timesOpened: 0,
  gameFocused: 0,
  opacityCalls: 0,
  release: "",
}));

vi.mock("node:os", () => ({ release: () => desktop.release }));

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    BrowserWindow: class extends EventEmitter {
      hide() {
        desktop.open = false;
      }

      showInactive() {
        desktop.open = true;
        desktop.timesOpened++;
      }

      isVisible() {
        return desktop.open;
      }

      setOpacity(opacity: number) {
        desktop.opacity = opacity;
        desktop.opacityCalls++;
      }

      setIgnoreMouseEvents(ignore: boolean) {
        desktop.clicksPass = ignore;
      }
    },
  };
});

vi.mock("electron-overlay-window", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    OverlayController: {
      events: new EventEmitter(),
      focusTarget: () => {
        desktop.gameFocused++;
      },
    },
  };
});

const PLATFORM = process.platform;

function openWindow(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
  const window = new OverlayBrowserWindow({});
  window.showInactive();
  window.setIgnoreMouseEvents(false);
  return window;
}

beforeEach(() => {
  Object.assign(desktop, {
    open: false,
    opacity: 1,
    clicksPass: false,
    timesOpened: 0,
    gameFocused: 0,
    opacityCalls: 0,
    release: "10.0.26300",
  });
});

afterEach(() => {
  Object.defineProperty(process, "platform", { value: PLATFORM });
  OverlayController.events.removeAllListeners();
});

describe("OverlayBrowserWindow", () => {
  it("comes back on Windows without opening again, which Windows would animate", () => {
    const window = openWindow("win32");

    window.hide();
    expect(window.isVisible()).toBe(false);
    expect(desktop).toMatchObject({ open: true, opacity: 0 });

    window.showInactive();
    expect(window.isVisible()).toBe(true);
    expect(desktop).toMatchObject({ opacity: 1, timesOpened: 1 });
  });

  it("lets clicks through while it is transparent, also after a request for them", () => {
    const window = openWindow("win32");

    window.hide();
    expect(desktop.clicksPass).toBe(true);
    window.setIgnoreMouseEvents(false);
    expect(desktop.clicksPass).toBe(true);

    window.showInactive();
    window.setIgnoreMouseEvents(false);
    expect(desktop.clicksPass).toBe(false);
  });

  it("gives the focus to the game when the user chooses the transparent window", () => {
    const window = openWindow("win32");
    window.emit("focus");
    expect(desktop.gameFocused).toBe(0);

    window.hide();
    window.emit("focus");

    expect(desktop.gameFocused).toBe(1);
  });

  it("closes when the game does, and opens fully drawn with the next game", () => {
    const window = openWindow("win32");
    window.hide();

    OverlayController.events.emit("detach");
    expect(desktop.open).toBe(false);

    window.showInactive();
    expect(window.isVisible()).toBe(true);
    expect(desktop).toMatchObject({ open: true, opacity: 1 });
  });

  it("stays closed when it is hidden while closed", () => {
    const window = openWindow("win32");
    window.hideFully();

    window.hide();

    expect(desktop).toMatchObject({ open: false, opacity: 1 });
  });

  it.each(["win32", "linux", "darwin"] as const)(
    "stays in view on %s with staysVisible, and takes clicks again after the return",
    (platform) => {
      const window = openWindow(platform);
      window.staysVisible = true;

      window.hide();
      window.setIgnoreMouseEvents(false);
      window.emit("focus");
      expect(desktop).toMatchObject({
        open: true,
        opacity: 1,
        clicksPass: true,
        gameFocused: 1,
      });
      expect(window.isVisible()).toBe(false);

      window.showInactive();
      window.setIgnoreMouseEvents(false);
      expect(window.isVisible()).toBe(true);
      expect(desktop).toMatchObject({ clicksPass: false, timesOpened: 1 });
    },
  );

  it("closes with the game also with staysVisible", () => {
    const window = openWindow("win32");
    window.staysVisible = true;
    window.hide();

    OverlayController.events.emit("detach");

    expect(desktop.open).toBe(false);
  });

  it.each([
    ["10.0.19045", 0],
    ["10.0.22000", 1],
  ])("closes on Windows %s only below version 11", (version, opacityCalls) => {
    desktop.release = version;
    const window = openWindow("win32");

    window.hide();

    expect(window.isVisible()).toBe(false);
    expect(desktop.open).toBe(version !== "10.0.19045");
    expect(desktop.opacityCalls).toBe(opacityCalls);
    window.showInactive();
    expect(window.isVisible()).toBe(true);
    expect(desktop).toMatchObject({ open: true, opacity: 1 });
  });

  it("never sets the opacity on Windows 10, also with staysVisible", () => {
    desktop.release = "10.0.19045";
    const window = openWindow("win32");
    window.staysVisible = true;

    window.hide();
    expect(desktop.open).toBe(true);
    window.showInactive();

    expect(window.isVisible()).toBe(true);
    expect(desktop.opacityCalls).toBe(0);
  });

  it.each(["linux", "darwin"] as const)("closes on %s", (platform) => {
    const window = openWindow(platform);

    window.hide();

    expect(desktop).toMatchObject({ open: false, opacity: 1 });
  });
});
