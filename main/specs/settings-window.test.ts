import { beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "../src/RemoteLogger";
import { SettingsWindow } from "../src/windowing/SettingsWindow";
import { FakeServer } from "./fake-server";

type OpenHandler = (details: { url: string }) => { action: string };

/** A window on the fake desktop. */
interface DesktopWindow {
  url: string;
  shown: number;
  minimized: boolean;
  openLink: OpenHandler;
  emit: (event: string) => boolean;
}

// Stands in for the desktop: its windows, the links the app opens, and whether closing the last window quits the app
const desktop = vi.hoisted(() => ({
  windows: [] as DesktopWindow[],
  opened: [] as string[],
  keepsRunning: false,
  failure: null as Error | null,
}));

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    app: {
      on: (event: string) => {
        if (event === "window-all-closed") desktop.keepsRunning = true;
      },
    },
    shell: {
      openExternal: async (url: string) => {
        desktop.opened.push(url);
      },
    },
    BrowserWindow: class extends EventEmitter {
      url = "";
      shown = 0;
      minimized = false;
      openLink: OpenHandler = () => ({ action: "allow" });
      webContents = {
        setWindowOpenHandler: (handler: OpenHandler) => {
          this.openLink = handler;
        },
      };

      constructor() {
        super();
        desktop.windows.push(this);
      }

      removeMenu() {}

      show() {
        this.shown++;
      }

      isMinimized() {
        return this.minimized;
      }

      restore() {
        this.minimized = false;
      }

      async loadURL(url: string) {
        if (desktop.failure) throw desktop.failure;
        this.url = url;
      }
    },
  };
});

const PAGE = "http://localhost:4321/index.html";

function createWindow(pageUrl?: string) {
  const logger = new Logger(new FakeServer());
  const settings = new SettingsWindow(logger);
  settings.pageUrl = pageUrl;
  return { logger, settings };
}

beforeEach(() => {
  vi.stubEnv("STATIC", "icons");
  desktop.windows = [];
  desktop.opened = [];
  desktop.keepsRunning = false;
  desktop.failure = null;
});

describe("SettingsWindow", () => {
  it("shows only the settings of the page, once they are drawn", () => {
    createWindow(PAGE).settings.open();

    const [window] = desktop.windows;
    expect(window.url).toBe(`${PAGE}#settings`);
    expect(window.shown).toBe(0);
    window.emit("ready-to-show");
    expect(window.shown).toBe(1);
  });

  it("opens nothing before the server listens", () => {
    createWindow().settings.open();
    expect(desktop.windows).toEqual([]);
  });

  it("brings the open window to the front, and opens a new one after a close", () => {
    const { settings } = createWindow(PAGE);
    settings.open();
    const [window] = desktop.windows;
    window.minimized = true;

    settings.open();
    expect(desktop.windows).toHaveLength(1);
    expect(window).toMatchObject({ shown: 1, minimized: false });

    window.emit("closed");
    settings.open();
    expect(desktop.windows).toHaveLength(2);
  });

  it("opens a link in the browser of the user", () => {
    createWindow(PAGE).settings.open();

    const answer = desktop.windows[0].openLink({ url: "https://a.example/" });

    expect(answer).toEqual({ action: "deny" });
    expect(desktop.opened).toEqual(["https://a.example/"]);
  });

  it("leaves the app running when it was the only window", () => {
    createWindow(PAGE);
    expect(desktop.keepsRunning).toBe(true);
  });

  it("logs a page that does not load", async () => {
    const { logger, settings } = createWindow(PAGE);
    desktop.failure = new Error("ERR_CONNECTION_REFUSED");

    settings.open();
    await new Promise((resolve) => setImmediate(resolve));

    expect(logger.history).toContain(
      "error [Settings] Cannot load the page: ERR_CONNECTION_REFUSED",
    );
  });
});
