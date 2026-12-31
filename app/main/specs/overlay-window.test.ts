import type { IncomingHttpHeaders } from "node:http";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IpcEvent } from "../../ipc/types";
import { Logger } from "../src/RemoteLogger";
import { RunKey } from "../src/run-key";
import { isOverlayUserAgent } from "../src/user-agent";
import { GameWindow } from "../src/windowing/GameWindow";
import type { OverlayBrowserWindow } from "../src/windowing/OverlayBrowserWindow";
import {
  OverlayWindow,
  type OverlaySettings,
} from "../src/windowing/OverlayWindow";
import { FakeHeaders } from "./fake-headers";
import { FakeServer } from "./fake-server";
import type { FakeSession } from "./fake-session";
import { FakeWebView } from "./fake-web-view";

// Stands in for the desktop: the overlay window main creates, the game window it follows, and every dialog,
// link and focus change. With failure set, each page load and link rejects with it.
const desktop = vi.hoisted(() => ({
  windows: [] as Array<{
    options: Record<string, unknown>;
    menu: Array<{ role: string }>;
    visible: boolean;
    alwaysOnTop: string[];
    loaded: string[];
    /** The headers that each load sends. */
    headers: IncomingHttpHeaders[];
    devTools: unknown[];
    userAgent: string;
    session?: FakeSession;
    contents: {
      emit: (event: string, ...args: unknown[]) => void;
      openWindow?: (details: { url: string }) => { action: string };
    };
  }>,
  opened: [] as string[],
  errors: [] as Array<{ title: string; content: string }>,
  focus: [] as string[],
  attached: [] as Array<{ window: unknown; title: string }>,
  besideTaskbar: [] as unknown[],
  failure: null as Error | null,
  headers: null as FakeHeaders | null,
}));

vi.mock("../src/windowing/taskbar-flag", () => ({
  showTaskbarBeside: async (window: unknown) => {
    desktop.besideTaskbar.push(window);
  },
}));

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  const { FakeSession } = await import("./fake-session");
  class FakeContents extends EventEmitter {
    readonly session = new FakeSession();

    readonly mainFrame = {
      processId: 7,
      routingId: desktop.windows.length + 1,
    };

    constructor(private readonly state: (typeof desktop.windows)[number]) {
      super();
      Object.assign(this.session.webRequest, desktop.headers?.webRequest);
      state.session = this.session;
    }

    getUserAgent() {
      return this.state.userAgent;
    }

    setUserAgent(userAgent: string) {
      this.state.userAgent = userAgent;
    }

    setWindowOpenHandler(
      handler: (details: { url: string }) => { action: string },
    ) {
      this.state.contents.openWindow = handler;
    }

    openDevTools(options: unknown) {
      this.state.devTools.push(options);
    }

    getURL() {
      return this.state.loaded.at(-1) ?? "";
    }
  }
  class BrowserWindow extends EventEmitter {
    readonly webContents;
    private readonly state: (typeof desktop.windows)[number];
    constructor(options: Record<string, unknown>) {
      super();
      this.state = {
        options,
        menu: [],
        visible: true,
        alwaysOnTop: [],
        loaded: [],
        headers: [],
        devTools: [],
        userAgent: "Browser/1 kalandra-main/1.0 Electron/44.9.3",
        contents: { emit: () => {} },
      };
      this.webContents = new FakeContents(this.state);
      this.state.contents.emit = (event, ...args) =>
        this.webContents.emit(event, ...args);
      desktop.windows.push(this.state);
    }

    setMenu(menu: Array<{ role: string }>) {
      this.state.menu = menu;
    }

    async loadURL(url: string) {
      this.state.loaded.push(url);
      this.state.headers.push(desktop.headers?.sentTo(url, "window") ?? {});
      if (desktop.failure) throw desktop.failure;
    }

    isVisible() {
      return this.state.visible;
    }

    hide() {
      this.state.visible = false;
    }

    showInactive() {
      this.state.visible = true;
    }

    setAlwaysOnTop(flag: boolean, level: string) {
      if (flag) this.state.alwaysOnTop.push(level);
    }
  }
  return {
    BrowserWindow,
    screen: new EventEmitter(),
    Menu: { buildFromTemplate: (template: unknown) => template },
    shell: {
      openExternal: async (url: string) => {
        if (desktop.failure) throw desktop.failure;
        desktop.opened.push(url);
      },
    },
    dialog: {
      showErrorBox: (title: string, content: string) => {
        desktop.errors.push({ title, content });
      },
    },
  };
});

vi.mock("electron-overlay-window", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    OVERLAY_WINDOW_OPTS: {
      transparent: true,
      // The library's own value on each platform
      get resizable() {
        return process.platform !== "linux";
      },
    },
    OverlayController: {
      events: new EventEmitter(),
      activateOverlay: () => {
        desktop.focus.push("overlay");
      },
      focusTarget: () => {
        desktop.focus.push("game");
      },
      attachByTitle: (window: unknown, title: string) => {
        desktop.attached.push({ window, title });
      },
    },
  };
});

// The real one would press keys on this computer
vi.mock("uiohook-napi", () => ({
  uIOhook: { keyToggle: () => {} },
  UiohookKey: {},
}));

const { OverlayController } = await import("electron-overlay-window");
const PLATFORM = process.platform;

let server: FakeServer;
let game: GameWindow;
let runKey: RunKey;

function createOverlay() {
  const overlay = new OverlayWindow(server, new Logger(server), game);
  return { overlay, shown: desktop.windows[desktop.windows.length - 1] };
}

function settings(
  windowTitle: string,
  hideOverlayOnBlur: boolean,
  alwaysShowOverlay = false,
): OverlaySettings {
  return {
    overlayKey: "Shift + Space",
    windowTitle,
    alwaysShowOverlay,
    hideOverlayOnBlur,
  };
}

// The fakes answer at once, so two ticks later each load and link has ended
async function loadsEnded() {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

function sent(name: IpcEvent["name"]) {
  return server.sent.filter((event) => event.name === name);
}

function keyDown(code: string, modifiers: { shift?: boolean } = {}) {
  return {
    type: "keyDown",
    code,
    control: false,
    shift: modifiers.shift ?? false,
    alt: false,
  };
}

const RESET_PREFERENCES = {
  nodeIntegration: false,
  contextIsolation: true,
  webSecurity: true,
  disablePopups: true,
  sandbox: true,
};

function attachWebview(window: (typeof desktop.windows)[number], src: string) {
  // What Electron emits before a <webview> starts, with the preferences that a page can ask for
  let prevented = false;
  const event = {
    preventDefault: () => {
      prevented = true;
    },
  };
  const webPreferences = {
    preload: "/page/preload.js",
    partition: "persist:other",
    nodeIntegration: true,
    contextIsolation: false,
    webSecurity: false,
    disablePopups: false,
  };
  window.contents.emit("will-attach-webview", event, webPreferences, { src });
  return { prevented, webPreferences };
}

beforeEach(() => {
  vi.stubEnv("STATIC", "icons");
  vi.stubEnv("VITE_DEV_SERVER_URL", "");
  server = new FakeServer();
  game = new GameWindow();
  runKey = new RunKey();
  desktop.headers = new FakeHeaders();
  desktop.windows = [];
  desktop.opened = [];
  desktop.errors = [];
  desktop.focus = [];
  desktop.attached = [];
  desktop.besideTaskbar = [];
  desktop.failure = null;
});

afterEach(() => {
  Object.defineProperty(process, "platform", { value: PLATFORM });
  OverlayController.events.removeAllListeners();
  game.removeAllListeners();
  vi.unstubAllEnvs();
});

describe("OverlayWindow", () => {
  it("lets the taskbar show beside its window", () => {
    const { overlay } = createOverlay();
    overlay.updateOpts(settings("Path of Exile 2", false));

    expect(desktop.besideTaskbar).toEqual([desktop.attached[0].window]);
  });

  it.each([
    ["win32", true, false],
    ["linux", false, false],
    ["darwin", true, true],
  ] as const)(
    "creates the window on %s with rounded corners %s and edges to drag %s",
    (platform, rounded, resizable) => {
      Object.defineProperty(process, "platform", { value: platform });

      const { shown } = createOverlay();

      expect(shown.options).toMatchObject({
        icon: path.join(__dirname, "../src/windowing/icons", "icon.png"),
        transparent: true,
        roundedCorners: rounded,
        resizable,
      });
      expect(shown.menu.map((item) => item.role)).toEqual([
        "editMenu",
        "toggleDevTools",
      ]);
    },
  );

  it("adds the reload key to the menu only in a dev run", () => {
    vi.stubEnv("VITE_DEV_SERVER_URL", "http://localhost:5173");

    const { shown } = createOverlay();

    expect(shown.menu.map((item) => item.role)).toEqual([
      "editMenu",
      "reload",
      "toggleDevTools",
    ]);
  });

  it("loads the app page from the loopback address and the port, or from the dev server with the dev tools", async () => {
    const { overlay, shown } = createOverlay();
    overlay.loadAppPage({ host: "0.0.0.0", port: 4321 }, runKey);
    vi.stubEnv("VITE_DEV_SERVER_URL", "http://localhost:5173");
    overlay.loadAppPage({ host: "0.0.0.0", port: 4321 }, runKey);
    await loadsEnded();

    expect(shown.loaded).toEqual([
      "http://127.0.0.1:4321/index.html",
      "http://localhost:5173",
    ]);
    expect(shown.devTools).toEqual([{ mode: "detach", activate: false }]);
  });

  it("sends the key of the run with each load, and not from a web view", async () => {
    const { overlay, shown } = createOverlay();
    overlay.loadAppPage({ host: "127.0.0.1", port: 4321 }, runKey);
    vi.stubEnv("VITE_DEV_SERVER_URL", "http://localhost:5173");
    overlay.loadAppPage({ host: "127.0.0.1", port: 4321 }, runKey);
    await loadsEnded();

    expect(shown.headers.map((headers) => runKey.isIn(headers))).toEqual([
      true,
      true,
    ]);
    const page = "http://127.0.0.1:4321/config";
    const ofWebView = desktop.headers?.sentTo(page, "webview");
    expect(runKey.isIn(ofWebView ?? {})).toBe(false);
  });

  it("opens a link to the app page in the browser at the server's address without the overlay window", () => {
    process.argv.push("--no-overlay");
    try {
      const { overlay } = createOverlay();
      overlay.loadAppPage({ host: "192.168.1.20", port: 4321 }, runKey);
    } finally {
      process.argv.pop();
    }

    expect(desktop.windows).toHaveLength(0);
    expect(desktop.opened).toEqual([
      expect.stringMatching(
        /^http:\/\/192\.168\.1\.20:4321\/open-page\?code=[\w-]{43}$/,
      ),
    ]);
  });

  it("names the main frame of its page, and none without the overlay window", () => {
    const { overlay } = createOverlay();
    expect(overlay.pageFrame).toEqual({ processId: 7, routingId: 1 });

    process.argv.push("--no-overlay");
    try {
      expect(createOverlay().overlay.pageFrame).toBeUndefined();
    } finally {
      process.argv.pop();
    }
  });

  it("opens a link of the page in the browser instead of a new window", () => {
    const { shown } = createOverlay();

    const openWindow = shown.contents.openWindow;
    expect(openWindow).toBeDefined();
    const result = openWindow?.({ url: "https://example.com/" });

    expect(result).toEqual({ action: "deny" });
    expect(desktop.opened).toEqual(["https://example.com/"]);
  });

  it("keeps its page from loading another site, and lets it reload", async () => {
    const { overlay, shown } = createOverlay();
    overlay.loadAppPage({ host: "127.0.0.1", port: 4321 }, runKey);
    await loadsEnded();
    const navigate = (url: string) => {
      let isPrevented = false;
      const event = {
        preventDefault: () => {
          isPrevented = true;
        },
      };
      shown.contents.emit("will-navigate", event, url);
      return isPrevented;
    };

    expect(navigate("http://127.0.0.1:4321/index.html")).toBe(false);
    expect(navigate("https://www.pathofexile.com/trade2")).toBe(true);
    expect(navigate("http://localhost:4321/index.html")).toBe(true);
    expect(navigate("file:///C:/Users/someone/page.html")).toBe(true);
    expect(navigate("not a url")).toBe(true);
    expect(server.logEntries()).toEqual([
      expect.stringContaining(
        "warn [Overlay] Kept the page from loading another site (https://www.pathofexile.com)\n",
      ),
      expect.stringContaining("another site (http://localhost:4321)\n"),
      expect.stringContaining("another site (file://)\n"),
      expect.stringContaining("another site (not a URL)\n"),
    ]);
  });

  it("opens no address of the page that is not a web address", () => {
    const { shown } = createOverlay();

    const result = shown.contents.openWindow?.({
      url: "file:///C:/Windows/System32/calc.exe",
    });

    expect(result).toEqual({ action: "deny" });
    expect(desktop.opened).toEqual([]);
    expect(server.logEntries()).toEqual([
      expect.stringContaining(
        "warn [Overlay] Did not open a link that is not a web address (file:)\n",
      ),
    ]);
  });

  it("logs a page load and a link of the page that fail", async () => {
    desktop.failure = new Error("ERR_CONNECTION_REFUSED (-102)");
    const { overlay, shown } = createOverlay();

    overlay.loadAppPage({ host: "0.0.0.0", port: 4321 }, runKey);
    vi.stubEnv("VITE_DEV_SERVER_URL", "http://localhost:5173");
    overlay.loadAppPage({ host: "0.0.0.0", port: 4321 }, runKey);
    await loadsEnded();
    shown.contents.openWindow?.({ url: "https://example.com/" });
    await loadsEnded();

    expect(server.logEntries()).toEqual([
      expect.stringContaining(
        "error [Overlay] Cannot load the page: ERR_CONNECTION_REFUSED (-102)\n",
      ),
      expect.stringContaining(
        "error [Overlay] Cannot load the page: ERR_CONNECTION_REFUSED (-102)\n",
      ),
      expect.stringContaining(
        "error [Overlay] Cannot open a link: ERR_CONNECTION_REFUSED (-102)\n",
      ),
    ]);
  });

  it("logs an app page that the browser fails to open without the overlay window", async () => {
    desktop.failure = new Error("no browser is set");
    process.argv.push("--no-overlay");
    try {
      const { overlay } = createOverlay();
      overlay.loadAppPage({ host: "192.168.1.20", port: 4321 }, runKey);
    } finally {
      process.argv.pop();
    }
    await loadsEnded();

    expect(server.logEntries()).toEqual([
      expect.stringContaining(
        "error [Overlay] Cannot open http://192.168.1.20:4321: no browser is set\n",
      ),
    ]);
  });

  it("lets a web view open the trade site in the app's own session, with no preload, no Node.js, no new windows, an isolated context and web security", () => {
    const { shown } = createOverlay();

    const attach = attachWebview(
      shown,
      "https://www.pathofexile.com/trade2/search/poe2/Standard/abc",
    );

    expect(attach).toEqual({
      prevented: false,
      webPreferences: expect.objectContaining(RESET_PREFERENCES),
    });
    expect(attach.webPreferences).not.toHaveProperty("preload");
    expect(attach.webPreferences).not.toHaveProperty("partition");
    expect(server.logEntries()).toEqual([]);
  });

  it("stops a web view from loading an address that is not https, and lets its own page load", () => {
    const { shown } = createOverlay();
    const ownPage = "http://127.0.0.1:4321/index.html";

    expect(shown.session?.sends("window", ownPage)).toBe(true);
    expect(shown.session?.sends("webview", "https://example.com/")).toBe(true);
    expect(shown.session?.sends("webview", ownPage)).toBe(false);
    expect(server.logEntries()).toEqual([
      expect.stringContaining(
        "warn [Overlay] Stopped a web view from loading http://127.0.0.1:4321\n",
      ),
    ]);
  });

  it("keeps the page of a web view when its address changes to one that is not https", async () => {
    const { shown } = createOverlay();
    const webView = new FakeWebView();
    const first = webView.shown;
    shown.contents.emit("did-attach-webview", {}, webView);

    await expect(webView.loadURL("about:blank")).rejects.toThrow("https:");

    expect(webView.shown).toBe(first);
    expect(server.logEntries()).toEqual([
      expect.stringContaining(
        "warn [Overlay] Stopped a web view from loading about://\n",
      ),
    ]);
  });

  it("gives its page the User-Agent of the overlay window", () => {
    const { shown } = createOverlay();

    expect(isOverlayUserAgent(shown.userAgent)).toBe(true);
  });

  it.each([
    ["http://www.pathofexile.com/trade2", "http://www.pathofexile.com"],
    ["https://kalandra.ashoal.com/prices", "https://kalandra.ashoal.com"],
    [
      "https://www.pathofexile.com.evil.example/",
      "https://www.pathofexile.com.evil.example",
    ],
    ["file:///C:/Windows/win.ini", "file://"],
    ["not a url", "an address that is not a URL"],
  ])(
    "blocks and logs a web view that opens %s, with its preferences reset",
    (src, logged) => {
      const { shown } = createOverlay();

      const attach = attachWebview(shown, src);

      expect(attach).toEqual({
        prevented: true,
        webPreferences: expect.objectContaining(RESET_PREFERENCES),
      });
      expect(server.logEntries()).toEqual([
        expect.stringContaining(
          `warn [Overlay] Blocked a web view that opens ${logged}\n`,
        ),
      ]);
    },
  );

  it("attaches to the game window once, by the title from the settings", () => {
    const { overlay } = createOverlay();

    overlay.updateOpts(settings("Path of Exile 2", false));
    overlay.updateOpts(settings("Other title", false));

    expect(desktop.attached).toHaveLength(1);
    expect(desktop.attached[0].title).toBe("Path of Exile 2");
    expect(desktop.attached[0].window).toBeDefined();
  });

  it("keeps its window in view with the setting for it, and hides it again without", () => {
    const { overlay } = createOverlay();
    const staysVisible = () =>
      (desktop.attached[0].window as OverlayBrowserWindow).staysVisible;

    overlay.updateOpts(settings("Path of Exile 2", false, true));
    expect(staysVisible()).toBe(true);

    overlay.updateOpts(settings("Path of Exile 2", false));
    expect(staysVisible()).toBe(false);
  });

  it("shows an error when the game runs with administrator rights, and tells the page when it attaches", () => {
    createOverlay();

    OverlayController.events.emit("attach", { hasAccess: false });
    expect(desktop.errors).toEqual([
      {
        title: "PoE2 window: no access",
        content: expect.stringContaining(
          "Restart the game, and Steam if it starts the game, without administrator rights.",
        ),
      },
    ]);
    expect(sent("MAIN->OVERLAY::overlay-attached")).toHaveLength(0);

    OverlayController.events.emit("attach", { hasAccess: true });
    expect(desktop.errors).toHaveLength(1);
    expect(sent("MAIN->OVERLAY::overlay-attached")).toHaveLength(1);
  });

  it("follows the focus of the game window and tells the page", () => {
    const { overlay } = createOverlay();
    overlay.updateOpts(settings("Path of Exile 2", false));

    OverlayController.events.emit("focus");
    OverlayController.events.emit("blur");

    expect(
      sent("MAIN->OVERLAY::focus-change").map((event) => event.payload),
    ).toEqual([
      { game: true, overlay: false },
      { game: false, overlay: false },
    ]);
    expect(desktop.focus).toEqual([]);
  });

  it("opens the overlay again when the user comes back to the game from another program", () => {
    const { overlay } = createOverlay();
    overlay.updateOpts(settings("Path of Exile 2", true));
    OverlayController.events.emit("focus");
    overlay.assertOverlayActive();

    OverlayController.events.emit("focus");

    expect(desktop.focus).toEqual(["overlay", "overlay"]);
    expect(overlay.focus).toEqual({ game: false, overlay: true });
    expect(sent("MAIN->OVERLAY::focus-change").at(-1)?.payload).toEqual({
      game: false,
      overlay: true,
    });
  });

  it("leaves the overlay closed when the user closed it before going to another program", () => {
    const { overlay } = createOverlay();
    overlay.updateOpts(settings("Path of Exile 2", false));
    overlay.assertOverlayActive();
    overlay.assertGameActive();
    OverlayController.events.emit("blur");

    OverlayController.events.emit("focus");

    expect(desktop.focus).toEqual(["overlay", "game"]);
    expect(overlay.focus).toEqual({ game: true, overlay: false });
  });

  it("closes the overlay when the game takes the focus again right after", () => {
    const { overlay } = createOverlay();
    overlay.updateOpts(settings("Path of Exile 2", false));
    overlay.assertOverlayActive();

    OverlayController.events.emit("focus");
    OverlayController.events.emit("focus");

    expect(desktop.focus).toEqual(["overlay", "overlay"]);
    expect(overlay.focus).toEqual({ game: true, overlay: false });
  });

  it("names the current focus of the game window and the overlay", () => {
    const { overlay } = createOverlay();
    expect(overlay.focus).toEqual({ game: false, overlay: false });

    overlay.assertOverlayActive();
    expect(overlay.focus).toEqual({ game: false, overlay: true });

    overlay.assertGameActive();
    expect(overlay.focus).toEqual({ game: true, overlay: false });
  });

  it("moves the focus between the game and the overlay", async () => {
    const { overlay } = createOverlay();

    overlay.toggleActiveState();
    expect([overlay.isInteractable, game.isActive]).toEqual([true, false]);
    overlay.toggleActiveState();
    expect([overlay.isInteractable, game.isActive]).toEqual([false, true]);
    overlay.toggleActiveState();
    await server.emit("OVERLAY->MAIN::focus-game", undefined);

    expect(desktop.focus).toEqual(["overlay", "game", "overlay", "game"]);

    await server.emit("OVERLAY->MAIN::focus-overlay", undefined);
    expect(desktop.focus.at(-1)).toBe("overlay");
    expect(overlay.isInteractable).toBe(true);
  });

  it("handles the overlay key and Escape in the window and in a web view, on the next tick", async () => {
    const { overlay, shown } = createOverlay();
    overlay.updateOpts(settings("Path of Exile 2", false));
    const webView = new FakeWebView();
    shown.contents.emit("did-attach-webview", {}, webView);
    const prevented: string[] = [];
    const press = (
      target: { emit: (event: string, ...args: unknown[]) => unknown },
      input: ReturnType<typeof keyDown>,
    ) =>
      target.emit(
        "before-input-event",
        { preventDefault: () => prevented.push(input.code) },
        input,
      );

    press(shown.contents, keyDown("Space", { shift: true }));
    expect(overlay.isInteractable).toBe(false);
    await new Promise((resolve) => {
      process.nextTick(resolve);
    });
    expect(overlay.isInteractable).toBe(true);

    press(webView, keyDown("Escape"));
    press(webView, keyDown("KeyA"));
    await new Promise((resolve) => {
      process.nextTick(resolve);
    });

    expect(overlay.isInteractable).toBe(false);
    expect(prevented).toEqual(["Space", "Escape"]);
  });

  it("keeps the last used state that a page sends", async () => {
    const { overlay } = createOverlay();

    await server.emit("CLIENT->MAIN::used-recently", { isOverlay: false });

    expect(overlay.wasUsedRecently).toBe(false);
  });

  describe("with Hide overlay on blur", () => {
    it("hides the window while the game and the overlay are inactive, and shows it on top again", () => {
      const { overlay, shown } = createOverlay();
      overlay.updateOpts(settings("Path of Exile 2", true));

      OverlayController.events.emit("focus");
      OverlayController.events.emit("blur");
      expect(shown.visible).toBe(false);

      OverlayController.events.emit("focus");
      expect(shown.visible).toBe(true);
      expect(shown.alwaysOnTop).toEqual(["screen-saver"]);

      OverlayController.events.emit("blur");
      overlay.assertOverlayActive();
      expect(shown.visible).toBe(true);
    });

    it("really hides the window on Windows while the page has nothing to show", async () => {
      Object.defineProperty(process, "platform", { value: "win32" });
      const { overlay, shown } = createOverlay();
      overlay.updateOpts(settings("Path of Exile 2", true));
      OverlayController.events.emit("focus");

      await server.emit("OVERLAY->MAIN::render-state", { shouldShow: false });
      expect(shown.visible).toBe(false);

      await server.emit("OVERLAY->MAIN::render-state", { shouldShow: true });
      expect(shown.visible).toBe(true);
    });

    it("keeps the window hidden when the game gets the focus back after the overlay closed", async () => {
      // The library shows its window at each focus of the game, before GameWindow hears of it
      OverlayController.events.on("focus", () => {
        (desktop.attached[0].window as OverlayBrowserWindow).showInactive();
      });
      const { overlay, shown } = createOverlay();
      overlay.updateOpts(settings("Path of Exile 2", true));
      OverlayController.events.emit("focus");
      overlay.assertOverlayActive();
      await server.emit("OVERLAY->MAIN::render-state", { shouldShow: false });
      overlay.assertGameActive();
      expect(shown.visible).toBe(false);

      OverlayController.events.emit("focus");
      expect(shown.visible).toBe(false);

      await server.emit("OVERLAY->MAIN::render-state", { shouldShow: true });
      OverlayController.events.emit("focus");
      expect(shown.visible).toBe(true);
    });

    it("never hides the window with the setting off", () => {
      const { overlay, shown } = createOverlay();
      overlay.updateOpts(settings("Path of Exile 2", false));

      OverlayController.events.emit("focus");
      OverlayController.events.emit("blur");

      expect(shown.visible).toBe(true);
    });
  });
});
