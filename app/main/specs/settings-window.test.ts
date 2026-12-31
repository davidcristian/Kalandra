import type { IncomingHttpHeaders } from "node:http";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "../src/RemoteLogger";
import { RunKey } from "../src/run-key";
import { SettingsWindow } from "../src/windowing/SettingsWindow";
import { FakeHeaders } from "./fake-headers";
import { FakeServer } from "./fake-server";

type OpenHandler = (details: { url: string }) => { action: string };
type Navigate = (event: { preventDefault: () => void }, url: string) => void;

/** A window on the fake desktop. */
interface DesktopWindow {
  url: string;
  /** The headers that the load of the page sends. */
  headers: IncomingHttpHeaders;
  showOnCreate: boolean;
  shown: number;
  minimized: boolean;
  openLink: OpenHandler;
  navigate: Navigate;
  emit: (event: string) => boolean;
}

// Stands in for the desktop: its windows, the links the app opens, and whether closing the last window quits the app
const desktop = vi.hoisted(() => ({
  windows: [] as DesktopWindow[],
  opened: [] as string[],
  keepsRunning: false,
  failure: null as Error | null,
  session: null as FakeHeaders | null,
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
      headers: IncomingHttpHeaders = {};
      showOnCreate = true;
      shown = 0;
      minimized = false;
      openLink: OpenHandler = () => ({ action: "allow" });
      navigate: Navigate = () => undefined;
      webContents = {
        setWindowOpenHandler: (handler: OpenHandler) => {
          this.openLink = handler;
        },
        on: (_event: "will-navigate", listener: Navigate) => {
          this.navigate = listener;
        },
        getURL: () => this.url,
        session: desktop.session,
      };

      constructor(opts?: { show?: boolean }) {
        super();
        this.showOnCreate = opts?.show ?? true;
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
        this.headers = desktop.session?.sentTo(url, "window") ?? {};
      }
    },
  };
});

const PAGE = "http://localhost:4321/index.html";

function createWindow(pageUrl?: string, showImmediately = false) {
  const server = new FakeServer();
  const logger = new Logger(server);
  const runKey = new RunKey();
  const settings = new SettingsWindow(server, logger, runKey, showImmediately);
  settings.pageUrl = pageUrl;
  return { server, logger, runKey, settings };
}

// The fakes answer at once, so two ticks later the page has loaded or failed to
async function loadEnded() {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

beforeEach(() => {
  vi.stubEnv("STATIC", "icons");
  desktop.windows = [];
  desktop.opened = [];
  desktop.keepsRunning = false;
  desktop.failure = null;
  desktop.session = new FakeHeaders();
});

describe("SettingsWindow", () => {
  it("shows only the settings of the page, once they are drawn", async () => {
    createWindow(PAGE).settings.open();
    await loadEnded();

    const [window] = desktop.windows;
    expect(window.url).toBe(`${PAGE}#settings`);
    expect(window.showOnCreate).toBe(false);
    expect(window.shown).toBe(0);
    window.emit("ready-to-show");
    expect(window.shown).toBe(1);
  });

  it.each([PAGE, "http://localhost:5173"])(
    "sends the key of the run when it loads %s, and to no other port",
    async (address) => {
      const { runKey, settings } = createWindow(address);
      settings.open();
      await loadEnded();

      const [{ headers }] = desktop.windows;
      expect(runKey.isIn(headers)).toBe(true);
      const other = desktop.session?.sentTo("http://localhost:1/", "window");
      expect(runKey.isIn(other ?? {})).toBe(false);
    },
  );

  it("opens the guided setup when the overlay asks for it, and only then", async () => {
    const { server } = createWindow(PAGE);
    await server.emit("CLIENT->MAIN::user-action", { action: "quit" });
    expect(desktop.windows).toEqual([]);

    await server.emit("CLIENT->MAIN::user-action", { action: "open-setup" });
    await loadEnded();
    expect(desktop.windows.map(({ url }) => url)).toEqual([`${PAGE}#setup`]);
  });

  it("creates the window visible right away when showImmediately is set", () => {
    const { settings } = createWindow(PAGE, true);
    let focuses = 0;
    settings.onFocus = () => {
      focuses++;
    };
    settings.open();

    const [window] = desktop.windows;
    expect(window.showOnCreate).toBe(true);
    window.emit("ready-to-show");
    expect(window.shown).toBe(0);
    window.emit("focus");
    expect(focuses).toBe(1);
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

  it("keeps its page from loading another site", async () => {
    const { logger, settings } = createWindow(PAGE);
    settings.open();
    await loadEnded();
    const prevented: string[] = [];
    for (const url of [`${PAGE}#settings`, "https://a.example/page"]) {
      const event = { preventDefault: () => prevented.push(url) };
      desktop.windows[0].navigate(event, url);
    }

    expect(prevented).toEqual(["https://a.example/page"]);
    expect(logger.history).toContain(
      "warn [Settings] Kept the page from loading another site (https://a.example)\n",
    );
  });

  it("opens no address that is not a web address", () => {
    const { logger, settings } = createWindow(PAGE);
    settings.open();

    const answer = desktop.windows[0].openLink({ url: "ms-settings:privacy" });

    expect(answer).toEqual({ action: "deny" });
    expect(desktop.opened).toEqual([]);
    expect(logger.history).toContain(
      "warn [Settings] Did not open a link that is not a web address (ms-settings:)\n",
    );
  });

  it("leaves the app running when it was the only window", () => {
    createWindow(PAGE);
    expect(desktop.keepsRunning).toBe(true);
  });

  it("logs a page that does not load", async () => {
    const { logger, settings } = createWindow(PAGE);
    desktop.failure = new Error("ERR_CONNECTION_REFUSED");

    settings.open();
    await loadEnded();

    expect(logger.history).toContain(
      "error [Settings] Cannot load the page: ERR_CONNECTION_REFUSED",
    );
  });
});
