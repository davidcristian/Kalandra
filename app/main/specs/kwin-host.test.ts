import type { Rectangle } from "electron";
import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Logger } from "../src/RemoteLogger";
import { dbusString } from "../src/wayland/dbus-wire";
import {
  KwinOverlayHost,
  type KwinWindow,
} from "../src/wayland/kwin/kwin-host";
import {
  buildKwinScript,
  KWIN_BRIDGE_IFACE,
  KWIN_BRIDGE_PATH,
  KWIN_OVERLAY_TITLE,
  KWIN_PLUGIN_NAME,
} from "../src/wayland/kwin/kwin-script";
import {
  createWaylandBackend,
  resolveDesktopBackend,
} from "../src/wayland/wayland-backend";
import { FakeDbusDaemon } from "./fake-dbus";
import { FakeServer } from "./fake-server";

vi.mock("electron", () => ({
  clipboard: { readText: () => "", writeText: () => {} },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (text: string) => Buffer.from(text, "utf8"),
    decryptString: (buf: Buffer) => buf.toString("utf8"),
  },
}));

vi.mock("uiohook-napi", async () => {
  const { hook, Key } = await import("./fake-hook");
  return { uIOhook: hook, UiohookKey: Key };
});

vi.mock("electron-overlay-window", () => ({
  OVERLAY_WINDOW_OPTS: {},
  OverlayController: { events: new EventEmitter() },
}));

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "kalandra-kwin-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

function makeFakeWindow() {
  const state = {
    title: "",
    ignoreMouse: false,
    focusable: true,
    visible: false,
    bounds: { x: 0, y: 0, width: 800, height: 600 },
    showCalls: 0,
    hideCalls: 0,
    hideFullyCalls: 0,
    titleUpdateBlocked: false,
  };
  let onTitleUpdated: ((e: { preventDefault: () => void }) => void) | undefined;
  const win: KwinWindow = {
    setTitle(t: string) {
      state.title = t;
    },
    on(_event, listener) {
      onTitleUpdated = listener;
    },
    setIgnoreMouseEvents(ignore: boolean) {
      state.ignoreMouse = ignore;
    },
    setFocusable(focusable: boolean) {
      state.focusable = focusable;
    },
    isVisible: () => state.visible,
    showInactive() {
      state.visible = true;
      state.showCalls++;
    },
    show() {
      state.visible = true;
      state.showCalls++;
    },
    hide() {
      state.visible = false;
      state.hideCalls++;
    },
    hideFully() {
      state.visible = false;
      state.hideFullyCalls++;
    },
    setBounds(rect: Rectangle) {
      state.bounds = rect;
    },
  };
  return {
    win,
    state,
    triggerTitleUpdate() {
      onTitleUpdated?.({
        preventDefault() {
          state.titleUpdateBlocked = true;
        },
      });
    },
  };
}

describe("KwinOverlayHost", () => {
  it("loads the KWin script, relays attach/focus/bounds/cursor reports and sends commands", async () => {
    const daemon = new FakeDbusDaemon(":1.200");
    let loadedScriptContent = "";
    let ranScript = false;
    const unloaded: string[] = [];

    daemon.handle("org.kde.kwin.Scripting", "unloadScript", (msg) => {
      unloaded.push(dbusString(msg.body[0]));
      return { signature: "b", body: [true] };
    });
    let loadedScriptPath = "";
    let loadedScriptDirMode = 0;
    daemon.handle("org.kde.kwin.Scripting", "loadScript", async (msg) => {
      loadedScriptPath = dbusString(msg.body[0]);
      loadedScriptDirMode =
        (await fs.stat(path.dirname(loadedScriptPath))).mode & 0o777;
      loadedScriptContent = await fs.readFile(loadedScriptPath, "utf8");
      return { signature: "i", body: [7] };
    });
    daemon.handle("org.kde.kwin.Script", "run", () => {
      ranScript = true;
      return {};
    });
    daemon.handle("org.kde.KWin", "reconfigure", () => ({}));

    const scriptDir = path.join(tmpDir, "scripts");
    await fs.mkdir(scriptDir);
    const rulesFile = path.join(tmpDir, "kwinrulesrc");
    const dbus = await daemon.connectClient();
    const logger = new Logger(new FakeServer());
    const host = new KwinOverlayHost(
      dbus,
      logger,
      scriptDir,
      15_000,
      rulesFile,
      0,
    );
    const { win, state, triggerTitleUpdate } = makeFakeWindow();

    const events: string[] = [];
    host.events.on("attach", () => events.push("attach"));
    host.events.on("focus", () => events.push("focus"));
    host.events.on("blur", () => events.push("blur"));
    host.events.on("detach", () => events.push("detach"));
    host.events.on("moveresize", () => events.push("moveresize"));

    host.attachByTitle(win, "Path of Exile 2");
    await vi.waitFor(() => {
      expect(ranScript).toBe(true);
    });

    expect(state.title).toBe(KWIN_OVERLAY_TITLE);
    triggerTitleUpdate();
    expect(state.titleUpdateBlocked).toBe(true);
    expect(loadedScriptContent).toContain("Path of Exile 2");
    expect(loadedScriptContent).toContain(KWIN_OVERLAY_TITLE);
    // Windows has no such modes and reports 666 for each folder
    expect(loadedScriptDirMode).toBe(
      process.platform === "win32" ? 0o666 : 0o700,
    );
    expect(path.basename(loadedScriptPath)).toBe("script.js");
    // Temp directory stays on disk after Script.run() returns so KWin's QtConcurrent loader can read script.js
    expect(await fs.readdir(scriptDir)).toHaveLength(1);

    // Start long-poll NextCommand from KWin side; once KWin starts calling back, temp directory is cleaned up
    const pendingCmd = daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "NextCommand",
    );
    await vi.waitFor(async () => {
      expect(await fs.readdir(scriptDir)).toEqual([]);
    });

    const rect: Rectangle = { x: 100, y: 50, width: 2560, height: 1440 };
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [
        JSON.stringify({
          type: "attach",
          bounds: rect,
          cursor: { x: 500, y: 400 },
          fullScreen: true,
        }),
      ],
    );
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "overlay" })],
    );
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "debug", message: "layers ov=9 gm=5" })],
    );
    expect(logger.history).toContain("KWin overlay window attached");
    await vi.waitFor(async () => {
      expect(await fs.readFile(rulesFile, "utf8")).toContain("layer=overlay");
    });

    const placeReply = await pendingCmd;
    expect(JSON.parse(dbusString(placeReply.body[0]))).toEqual({
      op: "place",
      bounds: rect,
    });
    expect(host.targetBounds).toEqual(rect);
    // Cursor coordinates are normalized relative to the game window origin for Wayland multi-monitor support
    expect(host.cursorPos).toEqual({ x: 400, y: 350 });
    expect(state.visible).toBe(true);
    expect(state.ignoreMouse).toBe(true);

    // Focus game, move cursor, resize, activate overlay, focus game, switch away, detach
    const moves: Array<{ x: number; y: number }> = [];
    host.start((e) => moves.push({ x: e.x, y: e.y }));

    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [
        JSON.stringify({
          type: "active",
          game: true,
          overlay: false,
          bounds: rect,
        }),
      ],
    );
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "active", game: true, overlay: false })],
    );
    expect(host.targetHasFocus).toBe(true);
    expect(state.focusable).toBe(false);

    // Accidental focus on the overlay while click-through bounces back to game and stays click-through
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "active", game: false, overlay: true })],
    );
    expect(state.ignoreMouse).toBe(true);
    expect(state.focusable).toBe(false);

    // Portal prompt uses hideFully so alwaysShowOverlay cannot keep the window above KDE dialogs
    host.setPortalPrompt(true);
    expect(state.visible).toBe(false);
    expect(state.hideFullyCalls).toBe(1);
    host.setPortalPrompt(false);
    expect(state.visible).toBe(true);
    // Plain BrowserWindow without hideFully falls back to hide()
    const savedHideFully = win.hideFully;
    win.hideFully = undefined;
    host.setPortalPrompt(true);
    expect(state.hideCalls).toBe(1);
    win.hideFully = savedHideFully;
    host.setPortalPrompt(false);

    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "cursor", x: 610, y: 420 })],
    );
    expect(moves).toEqual([{ x: 510, y: 370 }]);
    expect(host.cursorPos).toEqual({ x: 510, y: 370 });

    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [
        JSON.stringify({
          type: "bounds",
          bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        }),
      ],
    );
    expect(host.targetBounds).toEqual({
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
    });

    host.activateOverlay();
    expect(state.ignoreMouse).toBe(false);
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "active", game: false, overlay: true })],
    );
    expect(host.targetHasFocus).toBe(false);
    expect(state.ignoreMouse).toBe(false);

    host.focusTarget();
    expect(state.ignoreMouse).toBe(true);

    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "active", game: false, overlay: false })],
    );
    expect(state.visible).toBe(false);

    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      ["not-json"],
    );
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "detach" })],
    );

    expect(events).toEqual([
      "attach",
      "focus",
      "focus",
      "moveresize",
      "blur",
      "blur",
      "blur",
      "detach",
    ]);

    await host.dispose();
    await host.dispose();
    const stopReply = await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "NextCommand",
    );
    expect(JSON.parse(dbusString(stopReply.body[0]))).toEqual({ op: "stop" });
    expect(unloaded).toContain(KWIN_PLUGIN_NAME);
    dbus.close();
  });

  it("logs an error when KWin rejects the script", async () => {
    const daemon = new FakeDbusDaemon(":1.201");
    daemon.handle("org.kde.kwin.Scripting", "loadScript", () => ({
      signature: "i",
      body: [-1],
    }));
    const dbus = await daemon.connectClient();
    const logger = new Logger(new FakeServer());
    const host = new KwinOverlayHost(
      dbus,
      logger,
      tmpDir,
      15_000,
      path.join(tmpDir, "kwinrulesrc-reject"),
      0,
    );

    host.attachByTitle(undefined, "Path of Exile 2");
    await vi.waitFor(() => {
      expect(logger.history).toContain(
        "error [Wayland] Cannot load KWin script: KWin rejected script (-1)",
      );
    });
    // Headless (--no-overlay) calls with no window do not throw
    host.activateOverlay();
    host.focusTarget();
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [
        JSON.stringify({
          type: "attach",
          bounds: { x: 0, y: 0, width: 0, height: 0 },
        }),
      ],
    );
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "active", game: false, overlay: false })],
    );
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "cursor", x: 10, y: 20 })],
    );
    await host.dispose();
    dbus.close();
  });

  it("waits for initial game geometry to settle before showing the overlay", async () => {
    const daemon = new FakeDbusDaemon(":1.205");
    daemon.handle("org.kde.kwin.Scripting", "loadScript", () => ({
      signature: "i",
      body: [1],
    }));
    daemon.handle("org.kde.kwin.Script", "run", () => ({}));
    daemon.handle("org.kde.KWin", "reconfigure", () => ({}));

    const dbus = await daemon.connectClient();
    const logger = new Logger(new FakeServer());
    const host = new KwinOverlayHost(
      dbus,
      logger,
      tmpDir,
      15_000,
      path.join(tmpDir, "kwinrulesrc-settle"),
      25,
    );
    const { win, state } = makeFakeWindow();
    let attached = 0;
    host.events.on("attach", () => attached++);
    host.attachByTitle(win, "Path of Exile 2");

    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [
        JSON.stringify({
          type: "attach",
          bounds: { x: 1280, y: 720, width: 2565, height: 1463 },
          fullScreen: false,
        }),
      ],
    );
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "active", game: true, overlay: false })],
    );
    // Still waiting for geometry to settle: overlay is neither resized nor mapped at the temporary bounds
    expect(state.showCalls).toBe(0);
    expect(state.bounds).toEqual({ x: 0, y: 0, width: 800, height: 600 });
    expect(attached).toBe(0);

    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [
        JSON.stringify({
          type: "bounds",
          bounds: { x: 0, y: 0, width: 2560, height: 1440 },
        }),
      ],
    );
    await vi.waitFor(() => {
      expect(attached).toBe(1);
    });
    expect(state.showCalls).toBe(1);
    expect(state.bounds).toEqual({ x: 0, y: 0, width: 2560, height: 1440 });

    await host.dispose();
    dbus.close();
  });

  it("waits for in-flight setup during dispose and removes the KWin rule it added", async () => {
    const daemon = new FakeDbusDaemon(":1.206");
    const unloaded: string[] = [];
    daemon.handle("org.kde.kwin.Scripting", "unloadScript", (msg) => {
      unloaded.push(dbusString(msg.body[0]));
      return { signature: "b", body: [true] };
    });
    daemon.handle("org.kde.kwin.Scripting", "loadScript", () => ({
      signature: "i",
      body: [9],
    }));
    daemon.handle("org.kde.kwin.Script", "run", () => ({}));
    daemon.handle("org.kde.KWin", "reconfigure", () => ({}));

    const rulesFile = path.join(tmpDir, "kwinrulesrc-inflight");
    await fs.writeFile(rulesFile, "[General]\nOrder=other\n", "utf8");

    const dbus = await daemon.connectClient();
    const logger = new Logger(new FakeServer());
    const host = new KwinOverlayHost(
      dbus,
      logger,
      tmpDir,
      15_000,
      rulesFile,
      0,
    );
    // Call dispose() immediately without waiting for attachByTitle's async rule/script calls
    host.attachByTitle(undefined, "Path of Exile 2");
    await host.dispose();

    expect(await fs.readFile(rulesFile, "utf8")).toBe(
      "[General]\nOrder=other\n",
    );
    expect(unloaded.filter((n) => n === KWIN_PLUGIN_NAME).length).toBe(2);
    dbus.close();
  });
});

describe("buildKwinScript and createWaylandBackend", () => {
  it("embeds target and overlay titles in the script and wires or fails backend startup cleanly", async () => {
    const js = buildKwinScript({
      busName: ":1.1",
      objectPath: "/p",
      iface: "org.test",
      targetTitle: "PoE2",
      overlayTitle: "Overlay",
    });
    expect(js).toContain('"targetTitle":"PoE2"');
    expect(js).toContain("workspace.cursorPosChanged");
    expect(js).toContain("steamwebhelper");

    // Execute the generated KWin script in a fake KWin workspace to verify Steam UI filtering and late class updates
    const reports: Array<{ type: string }> = [];
    const makeSignal = () => {
      const fns: Array<(...args: unknown[]) => void> = [];
      return {
        connect(fn: (...args: unknown[]) => void) {
          fns.push(fn);
        },
        emit(...args: unknown[]) {
          for (const fn of fns) fn(...args);
        },
      };
    };
    const windowAdded = makeSignal();
    const fakeWorkspace = {
      activeWindow: null as unknown,
      cursorPos: { x: 10, y: 20 },
      windowList: () => [],
      windowAdded,
      windowRemoved: makeSignal(),
      windowActivated: makeSignal(),
      cursorPosChanged: makeSignal(),
    };
    let nextCmdCb: ((raw?: string) => void) | undefined;
    const fakeCallDBus = (
      _bus: string,
      _path: string,
      _iface: string,
      method: string,
      payload: unknown,
    ) => {
      if (method === "Report" && typeof payload === "string") {
        reports.push(JSON.parse(payload) as { type: string });
      } else if (method === "NextCommand" && typeof payload === "function") {
        nextCmdCb = payload as (raw?: string) => void;
      }
    };
    vm.runInNewContext(js, {
      workspace: fakeWorkspace,
      callDBus: fakeCallDBus,
    });

    // Steam Properties window with resourceClass "steam" / resourceName "steamwebhelper" is ignored
    windowAdded.emit({
      caption: "PoE2",
      resourceClass: "steam",
      resourceName: "steamwebhelper",
      clientGeometry: { x: 0, y: 0, width: 842, height: 601 },
    });
    expect(reports.filter((r) => r.type === "attach")).toHaveLength(0);

    // A window that sets caption before WM_CLASS detaches as soon as windowClassChanged identifies Steam
    const lateSteam = {
      caption: "PoE2",
      resourceClass: "",
      resourceName: "",
      clientGeometry: { x: 0, y: 0, width: 842, height: 601 },
      windowClassChanged: makeSignal(),
    };
    windowAdded.emit(lateSteam);
    expect(reports.filter((r) => r.type === "attach")).toHaveLength(1);
    lateSteam.resourceClass = "steam";
    lateSteam.resourceName = "steamwebhelper";
    lateSteam.windowClassChanged.emit();
    expect(reports.filter((r) => r.type === "detach")).toHaveLength(1);

    // Real Proton game window attaches cleanly and relays KWin 6 frameGeometryChanged updates
    const gameWin = {
      caption: "PoE2",
      resourceClass: "steam_app_2694490",
      resourceName: "",
      frameGeometry: { x: 1280, y: 720, width: 2565, height: 1463 },
      frameGeometryChanged: makeSignal(),
      fullScreenChanged: makeSignal(),
    };
    windowAdded.emit(gameWin);
    expect(reports.filter((r) => r.type === "attach")).toHaveLength(2);
    gameWin.frameGeometry = { x: 0, y: 0, width: 2560, height: 1440 };
    gameWin.frameGeometryChanged.emit();
    expect(reports.filter((r) => r.type === "bounds")).toHaveLength(1);
    gameWin.fullScreenChanged.emit();
    expect(reports.filter((r) => r.type === "bounds")).toHaveLength(2);

    // An empty NextCommand reply (Kalandra exited) stops the KWin script from reporting further events
    nextCmdCb?.("");
    gameWin.frameGeometryChanged.emit();
    expect(reports.filter((r) => r.type === "bounds")).toHaveLength(2);

    // Watchdog QTimer stops the script if NextCommand never answers (such as after SIGKILL)
    const wdReports: Array<{ type: string }> = [];
    const wdAdded = makeSignal();
    const timers: Array<{
      interval: number;
      singleShot: boolean;
      started: number;
      stopped: number;
      timeout: ReturnType<typeof makeSignal>;
    }> = [];
    class FakeQTimer {
      interval = 0;
      singleShot = false;
      started = 0;
      stopped = 0;
      timeout = makeSignal();
      constructor() {
        timers.push(this);
      }

      start() {
        this.started++;
      }

      stop() {
        this.stopped++;
      }
    }
    vm.runInNewContext(js, {
      QTimer: FakeQTimer,
      workspace: {
        activeWindow: null,
        cursorPos: { x: 0, y: 0 },
        windowList: () => [],
        windowAdded: wdAdded,
        windowRemoved: makeSignal(),
        windowActivated: makeSignal(),
        cursorPosChanged: makeSignal(),
      },
      callDBus: (
        _b: string,
        _p: string,
        _i: string,
        method: string,
        payload: unknown,
      ) => {
        if (method === "Report" && typeof payload === "string") {
          wdReports.push(JSON.parse(payload) as { type: string });
        }
      },
    });
    expect(timers).toHaveLength(1);
    expect(timers[0].interval).toBe(35000);
    expect(timers[0].singleShot).toBe(true);
    expect(timers[0].started).toBe(1);
    timers[0].timeout.emit();
    expect(timers[0].stopped).toBe(1);
    wdAdded.emit({
      caption: "PoE2",
      resourceClass: "steam_app_2694490",
      resourceName: "",
      frameGeometry: { x: 0, y: 0, width: 1920, height: 1080 },
    });
    expect(wdReports).toHaveLength(0);

    const logger = new Logger(new FakeServer());
    const failed = await createWaylandBackend(
      "kwin",
      (dbus, log) => new KwinOverlayHost(dbus, log),
      logger,
      tmpDir,
      async () => {
        throw new Error("no bus");
      },
    );
    expect(failed).toBeNull();
    expect(logger.history).toContain(
      "error [Wayland] Cannot connect to session D-Bus: no bus",
    );

    // dispose() handles KWin unloadScript errors cleanly
    const daemonFailUnload = new FakeDbusDaemon(":1.203");
    daemonFailUnload.handle("org.kde.kwin.Scripting", "loadScript", () => ({
      signature: "i",
      body: [2],
    }));
    daemonFailUnload.handle("org.kde.kwin.Script", "run", () => ({}));
    const dbusFailUnload = await daemonFailUnload.connectClient();
    const hostFailUnload = new KwinOverlayHost(
      dbusFailUnload,
      logger,
      tmpDir,
      15_000,
      path.join(tmpDir, "kwinrulesrc-fail"),
    );
    hostFailUnload.attachByTitle(undefined, "Path of Exile 2");
    await vi.waitFor(() => {
      expect(logger.history).toContain(
        'info [Wayland] KWin script attached for "Path of Exile 2"',
      );
    });
    await hostFailUnload.dispose();
    dbusFailUnload.close();

    // dispose() leaves a pre-existing KWin rule untouched when ensureKwinOverlayRule returned false
    const existingRulesFile = path.join(tmpDir, "kwinrulesrc-manual");
    const manualRulesText = [
      "[General]",
      `Order=kalandra-wayland-overlay`,
      "",
      "[kalandra-wayland-overlay]",
      "Description=User custom rule",
      "layer=overlay",
      "layerrule=2",
      "",
    ].join("\n");
    await fs.writeFile(existingRulesFile, manualRulesText, "utf8");
    const daemonManual = new FakeDbusDaemon(":1.205");
    let manualReconfigures = 0;
    daemonManual.handle("org.kde.KWin", "reconfigure", () => {
      manualReconfigures++;
      return {};
    });
    daemonManual.handle("org.kde.kwin.Scripting", "loadScript", () => ({
      signature: "i",
      body: [3],
    }));
    daemonManual.handle("org.kde.kwin.Script", "run", () => ({}));
    daemonManual.handle("org.kde.kwin.Scripting", "unloadScript", () => ({
      signature: "b",
      body: [true],
    }));
    const dbusManual = await daemonManual.connectClient();
    const hostManual = new KwinOverlayHost(
      dbusManual,
      logger,
      tmpDir,
      15_000,
      existingRulesFile,
    );
    hostManual.attachByTitle(undefined, "Path of Exile 2");
    await hostManual.dispose();
    expect(manualReconfigures).toBe(0);
    expect(await fs.readFile(existingRulesFile, "utf8")).toBe(manualRulesText);
    dbusManual.close();

    const daemon = new FakeDbusDaemon(":1.202");
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "CreateSession",
      (msg) => {
        const token = dbusString(
          (msg.body[0] as Record<string, { value: string }>).handle_token.value,
        );
        const reqPath = `/org/freedesktop/portal/desktop/request/1_202/${token}`;
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [0, { session_handle: { signature: "s", value: "/sess/wb1" } }],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "ListShortcuts",
      (msg) => {
        const token = dbusString(
          (msg.body[1] as Record<string, { value: string }>).handle_token.value,
        );
        const reqPath = `/org/freedesktop/portal/desktop/request/1_202/${token}`;
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [
              0,
              {
                shortcuts: {
                  signature: "a(sa{sv})",
                  value: [
                    [
                      "kalandra-toggle-overlay",
                      {
                        trigger_description: {
                          signature: "s",
                          value: "Shift+Space",
                        },
                      },
                    ],
                  ],
                },
              },
            ],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "CreateSession",
      (msg) => {
        const token = dbusString(
          (msg.body[0] as Record<string, { value: string }>).handle_token.value,
        );
        const reqPath = `/org/freedesktop/portal/desktop/request/1_202/${token}`;
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [0, { session_handle: { signature: "s", value: "/sess/rd-wb1" } }],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "SelectDevices",
      (msg) => {
        const token = dbusString(
          (msg.body[1] as Record<string, { value: string }>).handle_token.value,
        );
        const reqPath = `/org/freedesktop/portal/desktop/request/1_202/${token}`;
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [0, {}],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle("org.freedesktop.portal.RemoteDesktop", "Start", (msg) => {
      const token = dbusString(
        (msg.body[2] as Record<string, { value: string }>).handle_token.value,
      );
      const reqPath = `/org/freedesktop/portal/desktop/request/1_202/${token}`;
      queueMicrotask(() => {
        daemon.emitSignal(
          reqPath,
          "org.freedesktop.portal.Request",
          "Response",
          "ua{sv}",
          [0, {}],
        );
      });
      return { signature: "o", body: [reqPath] };
    });
    let notifiedKeys = 0;
    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "NotifyKeyboardKeycode",
      () => {
        notifiedKeys++;
        return {};
      },
    );
    daemon.handle("org.freedesktop.portal.Session", "Close", () => ({}));
    const fakeServer = new FakeServer();
    const backendOk = await resolveDesktopBackend(logger, tmpDir, {
      platform: "linux",
      argv: ["app", "--ozone-platform=wayland"],
      env: { XDG_CURRENT_DESKTOP: "KDE" },
      server: fakeServer,
      connectDbus: async () => await daemon.connectClient(),
      hasClipboardTools: () => true,
    });
    expect(backendOk.desktopShortcutsConfig?.state).toEqual({
      available: true,
      missingClipboardTool: false,
      keyboardPermissionNeeded: true,
      bindings: {},
    });
    // syncBindings broadcasts KDE's active bindings to connected clients
    await backendOk.shortcutsDeps.registrar?.syncBindings?.([
      { shortcut: "Shift + Space", action: { type: "toggle-overlay" } },
    ]);
    expect(backendOk.desktopShortcutsConfig?.state.bindings).toEqual({
      "Shift + Space": "Shift+Space",
    });
    // Pressing a key before keyboard permission is granted broadcasts a reminder without prompting
    backendOk.shortcutsDeps.keys?.keyTap(46);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(
      fakeServer.sent.some(
        (m) =>
          m.name === "MAIN->CLIENT::desktop-shortcuts-config" &&
          m.payload.remindKeyboardPermission === true,
      ),
    ).toBe(true);
    // Granting keyboard access updates state, and unfocused game still blocks NotifyKeyboardKeycode
    await backendOk.shortcutsDeps.keys?.configure?.();
    expect(
      backendOk.desktopShortcutsConfig?.state.keyboardPermissionNeeded,
    ).toBe(false);
    backendOk.shortcutsDeps.keys?.keyTap(46);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(notifiedKeys).toBe(0);
    // Enabling logKeys in Settings -> Debug turns on Wayland debug entries
    await fakeServer.emit("CLIENT->MAIN::update-host-config", {
      shortcuts: [],
      controllerActions: [],
      restoreClipboard: false,
      clientLog: null,
      logKeys: true,
      logItems: false,
      libraryOutputPath: "",
      windowTitle: "Path of Exile 2",
      overlayKey: "Shift + Space",
      alwaysShowOverlay: false,
      hideOverlayOnBlur: false,
      stashScroll: false,
      initialDelay: 48,
      readClientLog: false,
      stashCapture: false,
      expeditionPrices: false,
      currencyFlip: false,
      language: "en",
      browserLink: false,
      builtinBrowser: false,
    });
    // Focus/blur/detach events drive the RemoteDesktop session lifecycle
    backendOk.overlayHost.events.emit("focus");
    backendOk.overlayHost.events.emit("blur", { overlay: true });
    backendOk.overlayHost.events.emit("blur", { overlay: false });
    backendOk.overlayHost.events.emit("detach");
    // Clicking an overlay widget (such as stash search) requests game focus then sends keys:
    // waitForTargetFocus waits until KWin confirms active g=true before delivering the keys
    const notifiedBeforeFocus = notifiedKeys;
    backendOk.overlayHost.focusTarget();
    backendOk.shortcutsDeps.keys?.keyTap(33, [29]);
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(notifiedKeys).toBe(notifiedBeforeFocus);
    await daemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "active", game: true, overlay: false })],
    );
    await vi.waitFor(() => {
      expect(notifiedKeys).toBe(notifiedBeforeFocus + 4);
    });
    await backendOk.dispose?.();

    // waitForTargetFocus returns false immediately without focusTarget(), on blur to another app, and on timeout
    const wfDaemon = new FakeDbusDaemon(":1.207");
    const wfDbus = await wfDaemon.connectClient();
    const wfHost = new KwinOverlayHost(
      wfDbus,
      logger,
      tmpDir,
      15_000,
      path.join(tmpDir, "kwinrulesrc-wf"),
      0,
      25,
    );
    expect(await wfHost.waitForTargetFocus()).toBe(false);
    wfHost.focusTarget();
    const blurWait = wfHost.waitForTargetFocus();
    await wfDaemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "Report",
      "s",
      [JSON.stringify({ type: "active", game: false, overlay: false })],
    );
    expect(await blurWait).toBe(false);
    wfHost.focusTarget();
    expect(await wfHost.waitForTargetFocus()).toBe(false);
    await wfHost.dispose();
    wfDbus.close();

    const daemonMissing = new FakeDbusDaemon(":1.204");
    const backend = await resolveDesktopBackend(logger, tmpDir, {
      platform: "linux",
      argv: ["app", "--ozone-platform=wayland"],
      env: { XDG_CURRENT_DESKTOP: "KDE" },
      connectDbus: async () => await daemonMissing.connectClient(),
      hasClipboardTools: () => false,
    });
    expect(backend.useGlobalHook).toBe(false);
    expect(backend.overlayHost.usesLogicalCoords).toBe(true);
    expect(backend.desktopShortcutsConfig?.state).toEqual({
      available: true,
      missingClipboardTool: true,
      keyboardPermissionNeeded: true,
      bindings: {},
    });
    expect(logger.history).toContain(
      "wl-clipboard (wl-paste and wl-copy) is not installed",
    );
    expect(backend.shortcutsDeps.enableGlobalHook).toBe(false);
    expect(backend.shortcutsDeps.getCursorPoint?.()).toEqual({ x: 0, y: 0 });
    await backend.dispose?.();

    const x11 = await resolveDesktopBackend(logger, tmpDir, {
      platform: "linux",
      argv: ["app", "--ozone-platform=x11"],
      env: { WAYLAND_DISPLAY: "wayland-1", XDG_CURRENT_DESKTOP: "KDE" },
      kwinRulesPath: path.join(tmpDir, "no-kwinrulesrc"),
    });
    expect(x11.useGlobalHook).toBe(true);
    expect(x11.overlayHost.usesLogicalCoords).toBe(false);
    expect(x11.dispose).toBeUndefined();

    const win = await resolveDesktopBackend(logger, tmpDir, {
      platform: "win32",
      argv: ["app", "--ozone-platform=wayland"],
    });
    expect(win.useGlobalHook).toBe(true);
    expect(win.dispose).toBeUndefined();

    const gnome = await resolveDesktopBackend(logger, tmpDir, {
      platform: "linux",
      argv: ["app", "--ozone-platform=wayland"],
      env: { XDG_CURRENT_DESKTOP: "GNOME" },
    });
    expect(gnome.useGlobalHook).toBe(true);
    expect(gnome.dispose).toBeUndefined();
    expect(logger.history).toContain("Unsupported Wayland compositor");

    const busFail = await resolveDesktopBackend(logger, tmpDir, {
      platform: "linux",
      argv: ["app", "--ozone-platform=wayland"],
      env: { XDG_CURRENT_DESKTOP: "KDE" },
      connectDbus: async () => {
        throw new Error("bus down");
      },
    });
    expect(busFail.useGlobalHook).toBe(true);
    expect(busFail.dispose).toBeUndefined();

    // NextCommand resolves with a noop heartbeat before D-Bus call timeout
    const hbDaemon = new FakeDbusDaemon(":1.203");
    const hbDbus = await hbDaemon.connectClient();
    const hbHost = new KwinOverlayHost(
      hbDbus,
      logger,
      tmpDir,
      15,
      path.join(tmpDir, "kwinrulesrc-hb"),
    );
    const noopReply = await hbDaemon.callClient(
      KWIN_BRIDGE_PATH,
      KWIN_BRIDGE_IFACE,
      "NextCommand",
    );
    expect(JSON.parse(dbusString(noopReply.body[0]))).toEqual({ op: "noop" });
    await hbHost.dispose();
    hbDbus.close();
  });
});
