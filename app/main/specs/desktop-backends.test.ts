import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ShortcutAction } from "../../ipc/types";
import { Logger } from "../src/RemoteLogger";
import type {
  ClipboardBackend,
  KeySender,
  PointerEvent,
  PointerTracker,
  ShortcutRegistrar,
} from "../src/shortcuts/input-backend";
import { Shortcuts } from "../src/shortcuts/Shortcuts";
import { GameWindow } from "../src/windowing/GameWindow";
import type { OverlayHost } from "../src/windowing/overlay-host";
import { OverlayWindow } from "../src/windowing/OverlayWindow";
import { WidgetAreaTracker } from "../src/windowing/WidgetAreaTracker";
import { hook, Key } from "./fake-hook";
import { FakeServer } from "./fake-server";

vi.mock("electron", () => ({
  BrowserWindow: Object,
  clipboard: { readText: () => "", writeText: () => {} },
  globalShortcut: { register: () => true, unregisterAll: () => {} },
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
}));

vi.mock("uiohook-napi", async () => {
  const { hook, Key } = await import("./fake-hook");
  return { uIOhook: hook, UiohookKey: Key };
});

vi.mock("electron-overlay-window", () => ({
  OVERLAY_WINDOW_OPTS: {},
  OverlayController: { events: new EventEmitter() },
}));

function makeFakeHost(): OverlayHost & {
  activated: number;
  focusedGame: number;
  attachedTitle: string;
} {
  const events = new EventEmitter();
  return {
    events,
    targetBounds: { x: 0, y: 0, width: 1920, height: 1080 },
    usesLogicalCoords: false,
    targetHasFocus: false,
    windowOpts: {},
    activated: 0,
    focusedGame: 0,
    attachedTitle: "",
    attachByTitle(_window, title) {
      this.attachedTitle = title;
    },
    activateOverlay() {
      this.activated++;
    },
    focusTarget() {
      this.focusedGame++;
    },
  };
}

const ITEM_TEXT = "Item Class: Rings\nRarity: Rare\nGale Loop\nAmethyst Ring";
const ticks = async () => {
  await new Promise((resolve) => setImmediate(resolve));
};

function createDesktop() {
  const server = new FakeServer();
  const logger = new Logger(server);
  const host = makeFakeHost();
  const game = new GameWindow(host);
  // The overlay window object then creates no BrowserWindow
  process.argv.push("--no-overlay");
  const overlay = new OverlayWindow(server, logger, game, host);
  process.argv.pop();

  const pressed: string[] = [];
  const system = { text: "", trackedAreas: 0 };
  let trigger: (entry: ShortcutAction) => void = () => {};
  const shortcuts = new Shortcuts(logger, overlay, game, server, {
    registrar: {
      releasePressedKeys: false,
      register(_actions, onTrigger) {
        trigger = onTrigger;
        return [];
      },
      unregisterAll() {},
    },
    keys: {
      keyTap(code) {
        pressed.push(`tap:${code}`);
        if (code === Key.C) system.text = ITEM_TEXT;
      },
      keyToggle(code, direction) {
        pressed.push(`${direction}:${code}`);
      },
    },
    clipboard: {
      readText: () => system.text,
      writeText(text) {
        system.text = text;
      },
    },
    pointer: {
      usesLogicalCoords: true,
      start() {
        system.trackedAreas++;
      },
      stop() {},
    },
    getCursorPoint: () => ({ x: 420, y: 240 }),
    enableGlobalHook: false,
  });
  const pressHotkey = async (entry: ShortcutAction) => {
    game.isActive = true;
    await ticks();
    trigger(entry);
  };
  return {
    server,
    host,
    game,
    overlay,
    pressed,
    system,
    shortcuts,
    pressHotkey,
  };
}

describe("the injected backends", () => {
  afterEach(() => {
    hook.reset();
  });

  it("follow the game window and move the focus through the host", () => {
    const { host, game, overlay } = createDesktop();
    game.attach(undefined, "Path of Exile 2");
    expect(host.attachedTitle).toBe("Path of Exile 2");
    expect(game.bounds).toEqual(host.targetBounds);

    host.events.emit("focus");
    expect(game.isActive).toBe(true);
    overlay.assertOverlayActive();
    overlay.assertGameActive();
    expect([host.activated, host.focusedGame]).toEqual([1, 1]);
    host.events.emit("blur");
    expect(game.isActive).toBe(false);
  });

  it("copy an item, with Ctrl pressed also for a hotkey that keeps it held", async () => {
    const { server, pressed, pressHotkey } = createDesktop();
    await pressHotkey({
      shortcut: "Ctrl + D",
      keepModKeys: true,
      action: { type: "copy-item", target: "price-check" },
    });

    await vi.waitFor(() => {
      expect(server.sent).toContainEqual({
        name: "MAIN->CLIENT::item-text",
        payload: {
          target: "price-check",
          clipboard: ITEM_TEXT,
          position: { x: 420, y: 240 },
          focusOverlay: false,
        },
      });
    });
    expect(pressed).toEqual([
      `down:${Key.Ctrl}`,
      `tap:${Key.C}`,
      `up:${Key.Ctrl}`,
    ]);
    expect(hook.pressed).toEqual([]);
  });

  it("search the stash for a hotkey and for the page", async () => {
    const { server, pressed, system, pressHotkey } = createDesktop();
    await pressHotkey({
      shortcut: "F5",
      action: { type: "stash-search", text: "ring" },
    });
    await ticks();
    expect([system.text, pressed.length]).toEqual(["ring", 3]);

    await vi.waitFor(async () => {
      await server.emit("CLIENT->MAIN::user-action", {
        action: "stash-search",
        text: "amulet",
      });
      await ticks();
      expect([system.text, pressed.length]).toEqual(["amulet", 6]);
    });
    expect(hook.pressed).toEqual([]);
  });

  it("track an area without a listener on the global hook", async () => {
    const { server, system } = createDesktop();
    await server.emit("OVERLAY->MAIN::track-area", {
      holdKey: "Ctrl",
      closeThreshold: 20,
      from: { x: 100, y: 100 },
      area: { x: 200, y: 200, width: 300, height: 200 },
      dpr: 2,
    });

    expect(system.trackedAreas).toBe(1);
    expect(hook.eventNames()).toEqual([]);
  });
});

describe("Shortcuts with injected Wayland-style backends", () => {
  it("supports async shortcut registration without releasing keys and logs registration failures", async () => {
    const server = new FakeServer();
    const logger = new Logger(server);
    const host = makeFakeHost();
    const game = new GameWindow(host);
    process.argv.push("--no-overlay");
    const overlay = new OverlayWindow(server, logger, game, host);
    process.argv.pop();

    let triggerCb: ((entry: ShortcutAction) => void) | undefined;
    let shouldFail = false;
    let shouldAbort = false;
    let unregistered = 0;
    const pressed: string[] = [];
    const keys: KeySender = {
      keyTap(code) {
        pressed.push(`tap:${code}`);
      },
      keyToggle(code, dir) {
        pressed.push(`${dir}:${code}`);
      },
    };
    let configuredShortcuts: string[] = [];
    const registrar: ShortcutRegistrar = {
      releasePressedKeys: false,
      async register(actions, onTrigger) {
        triggerCb = onTrigger;
        if (shouldFail) throw new Error("portal unavailable");
        if (shouldAbort) return undefined;
        return actions
          .filter((a) => a.shortcut === "F7")
          .map((a) => ({ shortcut: a.shortcut, reason: "taken" as const }));
      },
      async configure(actions) {
        configuredShortcuts = actions.map((a) => a.shortcut);
        return [];
      },
      unregisterAll() {
        unregistered++;
      },
    };
    let clipText = "";
    const clipboard: ClipboardBackend = {
      readText: async () => clipText,
      writeText: async (text) => {
        clipText = text;
      },
    };

    const shortcuts = new Shortcuts(logger, overlay, game, server, {
      registrar,
      keys,
      clipboard,
      getCursorPoint: () => ({ x: 420, y: 240 }),
      enableGlobalHook: false,
    });

    const f6: ShortcutAction = {
      shortcut: "F6",
      action: { type: "trigger-event", target: "read-screen" },
    };
    const f7: ShortcutAction = {
      shortcut: "F7",
      action: { type: "trigger-event", target: "other" },
    };
    shortcuts.updateActions({
      shortcuts: [f6, f7],
      controllerActions: [],
      stashScroll: false,
      logKeys: false,
      restoreClipboard: false,
    });

    game.isActive = true;
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));

    expect(server.sent.at(-1)).toEqual({
      name: "MAIN->CLIENT::unregistered-hotkeys",
      payload: { hotkeys: [{ shortcut: "F7", reason: "taken" }] },
    });

    triggerCb?.(f6);
    expect(pressed).toEqual([]);
    expect(server.sent).toContainEqual({
      name: "MAIN->CLIENT::widget-action",
      payload: { target: "read-screen", byController: false },
    });

    game.isActive = false;
    await new Promise((resolve) => setImmediate(resolve));
    expect(unregistered).toBe(1);

    // An aborted registration (undefined) must not wipe out the previously failed hotkeys
    const unregBeforeAbort = server.sent.filter(
      (e) => e.name === "MAIN->CLIENT::unregistered-hotkeys",
    ).length;
    shouldAbort = true;
    game.isActive = true;
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    expect(
      server.sent.filter((e) => e.name === "MAIN->CLIENT::unregistered-hotkeys")
        .length,
    ).toBe(unregBeforeAbort);
    shouldAbort = false;
    game.isActive = false;
    await new Promise((resolve) => setImmediate(resolve));

    // Draft shortcuts from Settings are forwarded to registrar.configure without persisting config
    await server.emit("CLIENT->MAIN::configure-desktop-shortcuts", {
      shortcuts: [f6],
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(configuredShortcuts).toEqual(["F6"]);
    expect(server.sent.at(-1)).toEqual({
      name: "MAIN->CLIENT::unregistered-hotkeys",
      payload: { hotkeys: [] },
    });

    shouldFail = true;
    game.isActive = true;
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    expect(logger.history).toContain(
      "error [Shortcuts] Failed to register shortcuts: portal unavailable",
    );
  });

  it("uses logical coordinates directly when PointerTracker reports usesLogicalCoords", async () => {
    const server = new FakeServer();
    const logger = new Logger(server);
    const host = makeFakeHost();
    const game = new GameWindow(host);
    process.argv.push("--no-overlay");
    const overlay = new OverlayWindow(server, logger, game, host);
    process.argv.pop();

    let moveCb: ((e: PointerEvent) => void) | undefined;
    let stopped = 0;
    const pointer: PointerTracker = {
      usesLogicalCoords: true,
      reportsModifiers: false,
      start(onMove) {
        moveCb = onMove;
      },
      stop() {
        stopped++;
      },
    };
    // eslint-disable-next-line no-new -- tracker listens to server events from its constructor
    new WidgetAreaTracker(server, overlay, pointer);

    await server.emit("OVERLAY->MAIN::track-area", {
      holdKey: "Ctrl",
      closeThreshold: 20,
      from: { x: 100, y: 100 },
      area: { x: 200, y: 200, width: 300, height: 200 },
      dpr: 2,
    });

    moveCb?.({ x: 115, y: 100 });
    expect(
      server.sent.filter(
        (e) => e.name === "MAIN->OVERLAY::hide-exclusive-widget",
      ),
    ).toHaveLength(0);

    moveCb?.({ x: 121, y: 100 });
    expect(
      server.sent.filter(
        (e) => e.name === "MAIN->OVERLAY::hide-exclusive-widget",
      ),
    ).toHaveLength(1);
    expect(stopped).toBe(1);

    // When pointer cannot report modifiers, moving from outside into area activates the overlay
    await server.emit("OVERLAY->MAIN::track-area", {
      holdKey: "Ctrl",
      closeThreshold: 40,
      from: { x: 180, y: 250 },
      area: { x: 200, y: 200, width: 300, height: 200 },
      dpr: 1,
    });
    moveCb?.({ x: 210, y: 250 });
    expect(overlay.isInteractable).toBe(true);
    moveCb?.({ x: 150, y: 250 });
    expect(overlay.isInteractable).toBe(false);
    expect(stopped).toBe(2);
  });
});
