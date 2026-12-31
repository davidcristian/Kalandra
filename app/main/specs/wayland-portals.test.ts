import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { UiohookKey } from "uiohook-napi";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShortcutAction } from "../../ipc/types";
import type { Encryption } from "../src/account/key-store";
import { Logger } from "../src/RemoteLogger";
import { pressKeysToCopyItemText } from "../src/shortcuts/input-backend";
import {
  shortcutDescription,
  shortcutToXdgTrigger,
  uiohookToEvdev,
} from "../src/wayland/evdev-keys";
import {
  GlobalShortcutsPortal,
  shortcutPortalId,
} from "../src/wayland/global-shortcuts";
import { parseBoundTriggers } from "../src/wayland/global-shortcuts-helpers";
import {
  callPortalRequest,
  closePortalSession,
  portalRequestPath,
  registerPortalAppId,
  setWaylandDebug,
  variantField,
  waylandDebug,
  withDelayedPrompt,
} from "../src/wayland/portal-request";
import {
  PortalTokenStore,
  type PortalTokens,
} from "../src/wayland/portal-tokens";
import {
  RemoteDesktopKeySender,
  type RemoteDesktopState,
} from "../src/wayland/remote-desktop";
import {
  type DbusDict,
  dbusString,
  type DbusValue,
  variant,
} from "../src/wayland/dbus-wire";
import { FakeDbusDaemon } from "./fake-dbus";
import { FakeServer } from "./fake-server";

vi.mock("electron", () => ({
  clipboard: { readText: () => "", writeText: () => {} },
  globalShortcut: { register: () => true, unregisterAll: () => {} },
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

function fakeEncryption(
  options: { available?: boolean; backend?: string } = {},
): Encryption {
  const { available = true, backend = "kwallet6" } = options;
  return {
    isEncryptionAvailable: () => available,
    getSelectedStorageBackend: () => backend,
    encryptString: (text) =>
      Buffer.from(`enc:${Buffer.from(text, "utf8").toString("base64")}`),
    decryptString: (buf) => {
      const raw = buf.toString("utf8");
      if (!raw.startsWith("enc:")) throw new Error("bad cipher");
      return Buffer.from(raw.slice(4), "base64").toString("utf8");
    },
  };
}

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "kalandra-portal-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("evdev-keys", () => {
  it("maps Kalandra shortcut names to XDG trigger strings and UiohookKey to evdev codes", () => {
    expect(shortcutToXdgTrigger("Ctrl + D")).toBe("CTRL+d");
    expect(shortcutToXdgTrigger("Shift + Space")).toBe("SHIFT+space");
    expect(shortcutToXdgTrigger("Ctrl + Alt + F6")).toBe("CTRL+ALT+F6");
    expect(shortcutToXdgTrigger("Meta + E")).toBe("LOGO+e");
    expect(shortcutToXdgTrigger("Numpad1")).toBe("KP_1");
    expect(uiohookToEvdev(UiohookKey.Ctrl)).toBe(29);
    expect(uiohookToEvdev(UiohookKey.C)).toBe(46);
    expect(uiohookToEvdev(UiohookKey.F)).toBe(33);
    expect(uiohookToEvdev(UiohookKey.V)).toBe(47);
    expect(uiohookToEvdev(UiohookKey.Enter)).toBe(28);
    expect(uiohookToEvdev(UiohookKey.Q)).toBeUndefined();
    expect(uiohookToEvdev(UiohookKey.Space)).toBeUndefined();
    expect(uiohookToEvdev(UiohookKey.F1)).toBeUndefined();
    expect(uiohookToEvdev(999999)).toBeUndefined();
    expect(
      shortcutDescription({
        shortcut: "Ctrl + D",
        action: { type: "copy-item", target: "price-check" },
      }),
    ).toBe("Kalandra price check (auto-hide)");
    expect(
      shortcutDescription({
        shortcut: "Ctrl + Alt + D",
        action: {
          type: "copy-item",
          target: "price-check",
          focusOverlay: true,
        },
      }),
    ).toBe("Kalandra price check (without auto-hide)");
    expect(
      shortcutDescription({
        shortcut: "Ctrl + I",
        action: { type: "copy-item", target: "item-check", focusOverlay: true },
      }),
    ).toBe("Kalandra item-check");
    expect(
      shortcutDescription({
        shortcut: "F5",
        action: { type: "paste-in-chat", text: "/hideout", send: true },
      }),
    ).toBe("Kalandra chat (/hideout)");

    // Portal IDs are keyed by semantic action so changing key combos does not orphan KDE entries
    expect(
      shortcutPortalId({
        shortcut: "Ctrl + D",
        action: { type: "copy-item", target: "price-check" },
      }),
    ).toBe("kalandra-copy-item-price-check");
    expect(
      shortcutPortalId({
        shortcut: "Ctrl + E",
        action: { type: "copy-item", target: "price-check" },
      }),
    ).toBe("kalandra-copy-item-price-check");
    expect(
      shortcutPortalId({
        shortcut: "Ctrl + Alt + D",
        action: {
          type: "copy-item",
          target: "price-check",
          focusOverlay: true,
        },
      }),
    ).toBe("kalandra-copy-item-price-check-locked");
    expect(
      shortcutPortalId({
        shortcut: "Shift + Space",
        action: { type: "toggle-overlay" },
      }),
    ).toBe("kalandra-toggle-overlay");
    expect(
      shortcutPortalId({
        shortcut: "F7",
        action: { type: "stash-search", text: "通貨" },
      }),
    ).not.toBe(
      shortcutPortalId({
        shortcut: "F8",
        action: { type: "stash-search", text: "地図" },
      }),
    );
    expect(
      shortcutPortalId({
        shortcut: "F7",
        action: { type: "stash-search", text: "map 通貨" },
      }),
    ).toContain("kalandra-stash-search-map-");
    expect(
      shortcutPortalId({
        shortcut: "F8",
        action: { type: "stash-search", text: "" },
      }),
    ).toBe("kalandra-stash-search-empty");
    expect(
      shortcutPortalId({
        shortcut: "F7",
        action: { type: "stash-search", text: "!reflect" },
      }),
    ).not.toBe(
      shortcutPortalId({
        shortcut: "F8",
        action: { type: "stash-search", text: "reflect" },
      }),
    );
    expect(
      shortcutPortalId({
        shortcut: "F7",
        action: { type: "stash-search", text: "a|b" },
      }),
    ).not.toBe(
      shortcutPortalId({
        shortcut: "F8",
        action: { type: "stash-search", text: "a b" },
      }),
    );
    expect(
      shortcutPortalId({
        shortcut: "F5",
        action: { type: "paste-in-chat", text: "/hideout", send: true },
      }),
    ).toContain("kalandra-paste-in-chat-hideout-");
  });
});

describe("PortalTokenStore", () => {
  it("encrypts tokens with safeStorage, writes atomically with mode 0600, and refuses basic_text", async () => {
    const logger = new Logger(new FakeServer());
    const enc = fakeEncryption();
    const store = new PortalTokenStore(tmpDir, logger, enc);
    expect(await store.load()).toEqual({});

    await store.save({ remoteDesktop: "tok-1" });
    expect(await store.load()).toEqual({ remoteDesktop: "tok-1" });
    const tokenFile = path.join(tmpDir, "wayland-portal.token");
    const stat = await fs.stat(tokenFile);
    expect(stat.mode & 0o777).toBe(0o600);
    expect(await fs.readdir(tmpDir)).toEqual(["wayland-portal.token"]);
    expect(await fs.readFile(tokenFile, "utf8")).not.toContain("tok-1");

    await fs.writeFile(tokenFile, "not-encrypted");
    expect(await store.load()).toEqual({});

    await fs.writeFile(tokenFile, enc.encryptString("{bad"));
    expect(await store.load()).toEqual({});

    await fs.writeFile(tokenFile, enc.encryptString("null"));
    expect(await store.load()).toEqual({});

    await fs.writeFile(tokenFile, enc.encryptString('{"remoteDesktop": 123}'));
    expect(await store.load()).toEqual({});

    // Non-ENOENT read failure (directory at token path) logs warning and returns empty
    await fs.rm(tokenFile, { force: true });
    await fs.mkdir(tokenFile);
    expect(await store.load()).toEqual({});
    expect(logger.history).toContain(
      "warn [Wayland] Cannot read portal tokens:",
    );
    await fs.rmdir(tokenFile);

    // Without system keyring encryption (unavailable or basic_text), nothing is written to disk
    const basicDir = path.join(tmpDir, "basic");
    const basicStore = new PortalTokenStore(
      basicDir,
      logger,
      fakeEncryption({ available: true, backend: "basic_text" }),
    );
    await basicStore.save({ remoteDesktop: "tok-nope" });
    await expect(fs.access(basicDir)).rejects.toThrow();
    expect(await basicStore.load()).toEqual({});
    expect(logger.history).toContain("The system cannot encrypt portal tokens");

    const unavailStore = new PortalTokenStore(
      basicDir,
      logger,
      fakeEncryption({ available: false }),
    );
    await unavailStore.save({ remoteDesktop: "tok-nope" });
    await expect(fs.access(basicDir)).rejects.toThrow();

    // A failed atomic write (e.g. read-only directory) leaves no temp file behind and rejects
    const roDir = path.join(tmpDir, "ro-tokens");
    await fs.mkdir(roDir);
    await fs.chmod(roDir, 0o555);
    const roStore = new PortalTokenStore(roDir, logger, enc);
    try {
      await expect(roStore.save({ remoteDesktop: "tok" })).rejects.toThrow();
      expect(await fs.readdir(roDir)).toEqual([]);
    } finally {
      await fs.chmod(roDir, 0o755);
    }
  });
});

describe("portal-request helpers", () => {
  it("reports false when Registry or Session.Close fail and rejects on timeout or invoke error", async () => {
    const daemon = new FakeDbusDaemon(":1.51");
    const dbus = await daemon.connectClient();

    expect(await registerPortalAppId(dbus)).toBe(false);
    expect(await closePortalSession(dbus, "/missing")).toBe(false);
    expect(variantField({ plain: "ok" }, "plain")).toBe("ok");

    await expect(
      callPortalRequest(dbus, "err_tok", 100, async () => {
        throw new Error("call failed");
      }),
    ).rejects.toThrow("call failed");

    await expect(
      callPortalRequest(dbus, "slow_tok", 10, async () => {
        daemon.emitSignal(
          "/org/freedesktop/portal/desktop/request/1_51/other",
          "org.freedesktop.portal.Request",
          "Response",
          "ua{sv}",
          [0, {}],
        );
        return ["/req/never"];
      }),
    ).rejects.toThrow("XDG portal request timed out (slow_tok)");

    const states: boolean[] = [];
    await withDelayedPrompt(
      (active) => states.push(active),
      async () => "fast",
      50,
    );
    expect(states).toEqual([]);

    await withDelayedPrompt(
      (active) => states.push(active),
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 25));
        return "slow";
      },
      5,
    );
    expect(states).toEqual([true, false]);

    expect(
      parseBoundTriggers({
        shortcuts: variant("a(sa{sv})", [
          ["", { trigger_description: variant("s", "F1") }],
          ["bad-shape"],
          ["ok", { trigger_description: variant("s", "Ctrl+D") }],
        ]),
      }),
    ).toEqual(new Map([["ok", "Ctrl+D"]]));

    const debugLogger = new Logger(new FakeServer());
    setWaylandDebug(false);
    waylandDebug(debugLogger, "hidden");
    expect(debugLogger.history).toBe("");
    setWaylandDebug(true);
    try {
      waylandDebug(debugLogger, "shown");
      expect(debugLogger.history).toContain("debug [Wayland] shown");
    } finally {
      setWaylandDebug(false);
    }

    dbus.close();
  });
});

describe("GlobalShortcutsPortal", () => {
  it("registers app ID, silently binds approved shortcuts, dispatches Activated and closes session on blur", async () => {
    const daemon = new FakeDbusDaemon(":1.50");
    const boundIds: string[] = [];
    const boundDescriptions: string[] = [];
    const closedSessions: string[] = [];
    let registeredApp = "";

    const actions: ShortcutAction[] = [
      {
        shortcut: "Ctrl + D",
        action: { type: "copy-item", target: "price-check" },
      },
      {
        shortcut: "Ctrl + Alt + D",
        action: {
          type: "copy-item",
          target: "price-check",
          focusOverlay: true,
        },
      },
      { shortcut: "Shift + Space", action: { type: "toggle-overlay" } },
      {
        shortcut: "F6",
        action: { type: "trigger-event", target: "read-screen" },
      },
      {
        shortcut: "F7",
        action: { type: "stash-search", text: "map" },
      },
      {
        shortcut: "F8",
        action: { type: "paste-in-chat", text: "/hideout", send: true },
      },
    ];

    daemon.handle("org.freedesktop.host.portal.Registry", "Register", (msg) => {
      registeredApp = dbusString(msg.body[0]);
      return {};
    });
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "CreateSession",
      (msg) => {
        const opts = msg.body[0] as DbusDict;
        const token = dbusString(variantField(opts, "handle_token"));
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [0, { session_handle: variant("s", "/sess/gs1") }],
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
          variantField(msg.body[1] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [
              0,
              {
                shortcuts: variant(
                  "a(sa{sv})",
                  actions
                    .slice(0, 5)
                    .map((entry) => [
                      shortcutPortalId(entry),
                      { trigger_description: variant("s", entry.shortcut) },
                    ]),
                ),
              },
            ],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "BindShortcuts",
      (msg) => {
        const list = msg.body[1] as Array<[string, DbusDict]>;
        boundIds.push(...list.map(([id]) => id));
        boundDescriptions.push(
          ...list.map(([, props]) =>
            dbusString(variantField(props, "description")),
          ),
        );
        const opts = msg.body[3] as DbusDict;
        const token = dbusString(variantField(opts, "handle_token"));
        const reqPath = portalRequestPath(daemon.uniqueName, token);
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
    daemon.handle("org.freedesktop.portal.Session", "Close", (msg) => {
      closedSessions.push(String(msg.path));
      return {};
    });

    const dbus = await daemon.connectClient();
    expect(await registerPortalAppId(dbus)).toBe(true);
    expect(registeredApp).toBe("io.github.davidcristian.kalandra");

    const logger = new Logger(new FakeServer());
    const portal = new GlobalShortcutsPortal(dbus, logger);
    const fired: string[] = [];
    const failed = await portal.register(actions, (entry) => {
      fired.push(entry.shortcut);
    });

    expect(failed).toEqual([]);
    // Chat commands are out of scope for initial Wayland support
    expect(boundIds).toEqual(actions.slice(0, 5).map(shortcutPortalId));
    expect(boundDescriptions).toEqual([
      "Kalandra price check (auto-hide)",
      "Kalandra price check (without auto-hide)",
      "Toggle Kalandra overlay",
      "Kalandra read-screen",
      "Kalandra stash search (map)",
    ]);

    daemon.emitSignal(
      "/org/freedesktop/portal/desktop",
      "org.freedesktop.portal.GlobalShortcuts",
      "Activated",
      "osta{sv}",
      ["/sess/other", shortcutPortalId(actions[0]), 122n, {}],
    );
    daemon.emitSignal(
      "/org/freedesktop/portal/desktop",
      "org.freedesktop.portal.GlobalShortcuts",
      "Activated",
      "osta{sv}",
      ["/sess/gs1", shortcutPortalId(actions[0]), 123n, {}],
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(fired).toEqual(["Ctrl + D"]);

    portal.unregisterAll();
    await new Promise((resolve) => setImmediate(resolve));
    expect(closedSessions).toEqual(["/sess/gs1"]);

    portal.dispose();
    dbus.close();
  });

  it("skips automatic popups for unapproved shortcuts, handles races and configures on demand", async () => {
    const daemon = new FakeDbusDaemon(":1.52");
    let createCode = 0;
    let bindCode = 0;
    let listCode = 0;
    let failList = false;
    let releaseCreate: (() => void) | undefined;
    let releaseList: (() => void) | undefined;
    let listedEntries: Array<[string, string]> = [];
    let bindCalls = 0;
    let lastBoundIds: string[] = [];
    let configureCalls = 0;
    let failConfigure = false;
    const closed: string[] = [];

    const f6: ShortcutAction = {
      shortcut: "F6",
      action: { type: "trigger-event", target: "read-screen" },
    };
    const f7: ShortcutAction = {
      shortcut: "F7",
      action: { type: "stash-search", text: "map" },
    };

    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "CreateSession",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[0] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        const respond = () => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [createCode, { session_handle: variant("s", "/sess/gs-race") }],
          );
        };
        if (releaseCreate) {
          releaseCreate = respond;
        } else {
          queueMicrotask(respond);
        }
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "ListShortcuts",
      (msg) => {
        if (failList) return { errorName: "org.freedesktop.DBus.Error.Failed" };
        const token = dbusString(
          variantField(msg.body[1] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        const respond = () => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [
              listCode,
              {
                shortcuts: variant(
                  "a(sa{sv})",
                  listedEntries.map(([id, trig]) => [
                    id,
                    { trigger_description: variant("s", trig) },
                  ]),
                ),
              },
            ],
          );
        };
        if (releaseList) {
          releaseList = respond;
        } else {
          queueMicrotask(respond);
        }
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "BindShortcuts",
      (msg) => {
        bindCalls++;
        const list = msg.body[1] as Array<[string, DbusDict]>;
        lastBoundIds = list.map(([id]) => id);
        const token = dbusString(
          variantField(msg.body[3] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [bindCode, {}],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "ConfigureShortcuts",
      () => {
        configureCalls++;
        if (failConfigure) {
          return { errorName: "org.freedesktop.DBus.Error.NotSupported" };
        }
        return {};
      },
    );
    daemon.handle("org.freedesktop.portal.Session", "Close", (msg) => {
      closed.push(String(msg.path));
      return {};
    });

    const dbus = await daemon.connectClient();
    const logger = new Logger(new FakeServer());
    const portal = new GlobalShortcutsPortal(dbus, logger);

    expect(await portal.register([], () => {})).toEqual([]);

    // No approved shortcuts: register skips BindShortcuts and ConfigureShortcuts, closes session, reports desktop-unapproved
    listedEntries = [];
    expect(await portal.register([f6], () => {})).toEqual([
      { shortcut: "F6", reason: "desktop-unapproved" },
    ]);
    expect(bindCalls).toBe(0);
    expect(configureCalls).toBe(0);
    expect(closed).toEqual(["/sess/gs-race"]);
    expect(logger.history).toContain(
      "info [Wayland] Wayland shortcuts not approved yet (open Settings, Hotkeys): F6",
    );
    // Repeated focus with the same unapproved list does not duplicate the log line
    const historyAfterFirst = logger.history;
    expect(await portal.register([f6], () => {})).toEqual([
      { shortcut: "F6", reason: "desktop-unapproved" },
    ]);
    expect(logger.history).toBe(historyAfterFirst);

    // Partial approval: only approved IDs are passed to BindShortcuts, missing IDs are reported as desktop-unapproved
    listedEntries = [[shortcutPortalId(f7), "F7"]];
    expect(await portal.register([f6, f7], () => {})).toEqual([
      { shortcut: "F6", reason: "desktop-unapproved" },
    ]);
    expect(bindCalls).toBe(1);
    expect(lastBoundIds).toEqual([shortcutPortalId(f7)]);
    expect(configureCalls).toBe(0);

    // ListShortcuts failure skips automatic BindShortcuts and reports desktop-unapproved
    listCode = 1;
    expect(await portal.register([f6], () => {})).toEqual([
      { shortcut: "F6", reason: "desktop-unapproved" },
    ]);
    expect(bindCalls).toBe(1);
    expect(logger.history).toContain(
      "warn [Wayland] GlobalShortcuts ListShortcuts failed; skipping automatic bind",
    );
    listCode = 0;

    // BindShortcuts refusal on approved shortcuts logs a warning and reports desktop-unapproved
    listedEntries = [[shortcutPortalId(f6), "F6"]];
    bindCode = 1;
    expect(await portal.register([f6], () => {})).toEqual([
      { shortcut: "F6", reason: "desktop-unapproved" },
    ]);
    expect(logger.history).toContain(
      "warn [Wayland] GlobalShortcuts BindShortcuts returned 1",
    );

    // Blur during CreateSession closes the late session and returns undefined so failed list is preserved
    bindCode = 0;
    closed.length = 0;
    releaseCreate = () => {};
    const inFlight = portal.register([f6], () => {});
    await new Promise((resolve) => setImmediate(resolve));
    portal.unregisterAll();
    releaseCreate();
    expect(await inFlight).toBeUndefined();
    expect(closed).toContain("/sess/gs-race");

    // Blur during ListShortcuts closes the session without calling BindShortcuts
    releaseCreate = undefined;
    closed.length = 0;
    const bindsBeforeListRace = bindCalls;
    releaseList = () => {};
    const inFlightList = portal.register([f6], () => {});
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    portal.unregisterAll();
    releaseList();
    expect(await inFlightList).toBeUndefined();
    expect(bindCalls).toBe(bindsBeforeListRace);
    expect(closed).toContain("/sess/gs-race");
    releaseList = undefined;

    // Blur during BindShortcuts keeps the session alive until BindShortcuts finishes, then closes it
    let releaseBind: (() => void) | undefined;
    closed.length = 0;
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "BindShortcuts",
      (msg) => {
        bindCalls++;
        const token = dbusString(
          variantField(msg.body[3] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        releaseBind = () => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [0, {}],
          );
        };
        return { signature: "o", body: [reqPath] };
      },
    );
    const inFlightBind = portal.register([f6], () => {});
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    portal.unregisterAll();
    // Re-focusing or clicking configure during BindShortcuts does not interrupt the active prompt
    expect(await portal.register([f6], () => {})).toBeUndefined();
    expect(await portal.configure([f6])).toBeUndefined();
    portal.unregisterAll();
    await new Promise((resolve) => setImmediate(resolve));
    expect(closed).toEqual([]);
    releaseBind?.();
    expect(await inFlightBind).toBeUndefined();
    expect(closed).toEqual(["/sess/gs-race"]);

    // Approved shortcut returned with empty trigger_description by BindShortcuts is reported as desktop-unapproved without opening ConfigureShortcuts
    let returnedShortcuts: Array<[string, DbusDict]> = [
      [
        shortcutPortalId(f6),
        {
          description: variant("s", "Kalandra read-screen"),
          trigger_description: variant("s", ""),
        },
      ],
    ];
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "BindShortcuts",
      (msg) => {
        bindCalls++;
        const token = dbusString(
          variantField(msg.body[3] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [bindCode, { shortcuts: variant("a(sa{sv})", returnedShortcuts) }],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    expect(await portal.register([f6], () => {})).toEqual([
      { shortcut: "F6", reason: "desktop-unapproved" },
    ]);
    expect(configureCalls).toBe(0);

    // configure() calls BindShortcuts for new shortcuts, falls back to ConfigureShortcuts when unbound and returns remaining unapproved hotkeys
    bindCalls = 0;
    configureCalls = 0;
    listedEntries = [];
    failConfigure = true;
    expect(await portal.configure([f6])).toEqual([
      { shortcut: "F6", reason: "desktop-unapproved" },
    ]);
    expect(bindCalls).toBe(1);
    expect(configureCalls).toBe(1);
    failConfigure = false;

    // configure() returns desktop-unapproved when user cancels BindShortcuts
    bindCode = 1;
    expect(await portal.configure([f6])).toEqual([
      { shortcut: "F6", reason: "desktop-unapproved" },
    ]);
    expect(bindCalls).toBe(2);
    expect(configureCalls).toBe(1);
    bindCode = 0;

    // When BindShortcuts omits an entry from shortcuts, it is also reported as desktop-unapproved
    listedEntries = [[shortcutPortalId(f6), "F6"]];
    returnedShortcuts = [];
    expect(await portal.register([f6], () => {})).toEqual([
      { shortcut: "F6", reason: "desktop-unapproved" },
    ]);

    // When BindShortcuts binds the new shortcut on an active session, configure() refreshes activeEntries so it fires immediately
    returnedShortcuts = [
      [
        shortcutPortalId(f6),
        {
          description: variant("s", "Kalandra read-screen"),
          trigger_description: variant("s", "F6"),
        },
      ],
      [
        shortcutPortalId(f7),
        {
          description: variant("s", "Kalandra stash search (map)"),
          trigger_description: variant("s", "F7"),
        },
      ],
    ];
    const firedOnActive: string[] = [];
    listedEntries = [[shortcutPortalId(f6), "F6"]];
    expect(
      await portal.register([f6], (e) => {
        firedOnActive.push(e.shortcut);
      }),
    ).toEqual([]);
    expect(await portal.configure([f6, f7])).toEqual([]);
    daemon.emitSignal(
      "/org/freedesktop/portal/desktop",
      "org.freedesktop.portal.GlobalShortcuts",
      "Activated",
      "osta{sv}",
      ["/sess/gs-race", shortcutPortalId(f7), 200n, {}],
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(firedOnActive).toEqual(["F7"]);
    expect(bindCalls).toBe(5);
    expect(configureCalls).toBe(1);

    // Creates and closes a temporary session when unregistered and all shortcuts already exist
    portal.unregisterAll();
    await new Promise((resolve) => setImmediate(resolve));
    closed.length = 0;
    listedEntries = [[shortcutPortalId(f6), "F6"]];
    expect(await portal.configure([f6])).toBeUndefined();
    expect(bindCalls).toBe(5);
    expect(configureCalls).toBe(2);
    expect(closed).toEqual(["/sess/gs-race"]);

    // Falls back to ConfigureShortcuts when ListShortcuts returns non-zero or errors
    listCode = 1;
    await portal.configure([f6]);
    expect(configureCalls).toBe(3);
    listCode = 0;
    failList = true;
    await portal.configure([f6]);
    expect(configureCalls).toBe(4);
    failList = false;

    // Empty actions list skips BindShortcuts and opens ConfigureShortcuts
    listedEntries = [];
    await portal.configure([]);
    expect(configureCalls).toBe(5);

    // CreateSession non-zero rejects, and missing session_handle rejects
    releaseCreate = undefined;
    createCode = 2;
    await expect(portal.register([f6], () => {})).rejects.toThrow(
      "GlobalShortcuts CreateSession failed (2)",
    );

    createCode = 0;
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "CreateSession",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[0] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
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
    await expect(portal.register([f6], () => {})).rejects.toThrow(
      "GlobalShortcuts returned no session handle",
    );

    portal.dispose();
    dbus.close();
  });

  it("reads KDE bindings via syncBindings and updates live on ShortcutsChanged", async () => {
    const daemon = new FakeDbusDaemon(":1.58");
    const closed: string[] = [];
    const priceCheck: ShortcutAction = {
      shortcut: "Ctrl + D",
      action: { type: "copy-item", target: "price-check" },
    };
    const locked: ShortcutAction = {
      shortcut: "Ctrl + Alt + D",
      action: { type: "copy-item", target: "price-check", focusOverlay: true },
    };
    const idPc = shortcutPortalId(priceCheck);
    const idLocked = shortcutPortalId(locked);

    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "CreateSession",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[0] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [0, { session_handle: variant("s", "/sess/gs-live") }],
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
          variantField(msg.body[1] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [
              0,
              {
                shortcuts: variant("a(sa{sv})", [
                  [idPc, { trigger_description: variant("s", "Ctrl+D") }],
                  [idLocked, { trigger_description: variant("s", "Maj+P") }],
                ]),
              },
            ],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "BindShortcuts",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[3] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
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
    daemon.handle("org.freedesktop.portal.Session", "Close", (msg) => {
      closed.push(String(msg.path));
      return {};
    });

    const dbus = await daemon.connectClient();
    const logger = new Logger(new FakeServer());
    const bindingsHistory: Array<Record<string, string>> = [];
    const failureHistory: Array<Array<{ shortcut: string; reason: string }>> =
      [];
    let configureUnsupported = 0;
    const portal = new GlobalShortcutsPortal(
      dbus,
      logger,
      undefined,
      (b) => {
        bindingsHistory.push(b);
      },
      () => {
        configureUnsupported++;
      },
    );
    portal.setFailureListener((failed) => {
      failureHistory.push(failed);
    });

    await portal.syncBindings([priceCheck, locked]);
    expect(bindingsHistory.at(-1)).toEqual({
      "Ctrl + D": "Ctrl+D",
      "Ctrl + Alt + D": "Maj+P",
    });
    expect(failureHistory.at(-1)).toEqual([]);
    expect(closed).toEqual(["/sess/gs-live"]);

    // Re-syncing without arguments (on Settings focus) refreshes bindings and unapproved status
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "ListShortcuts",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[1] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [
              0,
              {
                shortcuts: variant("a(sa{sv})", [
                  [idPc, { trigger_description: variant("s", "Ctrl+D") }],
                  [idLocked, { trigger_description: variant("s", "") }],
                ]),
              },
            ],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    await portal.syncBindings();
    expect(bindingsHistory.at(-1)).toEqual({
      "Ctrl + D": "Ctrl+D",
      "Ctrl + Alt + D": "",
    });
    expect(failureHistory.at(-1)).toEqual([
      { shortcut: "Ctrl + Alt + D", reason: "desktop-unapproved" },
    ]);

    // syncBindings skips empty action lists and swallows portal errors silently
    await portal.syncBindings([]);
    // When ConfigureShortcuts fails (xdg-desktop-portal < 1.21), warns and notifies Settings
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "ConfigureShortcuts",
      () => ({ errorName: "org.freedesktop.DBus.Error.UnknownMethod" }),
    );
    await portal.configure([priceCheck, locked]);
    expect(configureUnsupported).toBe(1);
    expect(logger.history).toContain(
      "warn [Wayland] GlobalShortcuts.ConfigureShortcuts is unavailable (requires xdg-desktop-portal 1.21+); open System Settings, Shortcuts, Kalandra manually",
    );
    const beforeErrSync = bindingsHistory.length;
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "CreateSession",
      () => ({ errorName: "org.freedesktop.DBus.Error.ServiceUnknown" }),
    );
    await portal.syncBindings([priceCheck]);
    expect(bindingsHistory.length).toBe(beforeErrSync);

    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "CreateSession",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[0] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [0, { session_handle: variant("s", "/sess/gs-live") }],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );

    await portal.register([priceCheck, locked], () => {});
    // ShortcutsChanged from another session handle is ignored
    const beforeOther = bindingsHistory.length;
    daemon.emitSignal(
      "/org/freedesktop/portal/desktop",
      "org.freedesktop.portal.GlobalShortcuts",
      "ShortcutsChanged",
      "oa(sa{sv})",
      [
        "/sess/other",
        [[idPc, { trigger_description: variant("s", "Ctrl+Z") }]],
      ],
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(bindingsHistory.length).toBe(beforeOther);

    // KDE user edits locked shortcut and disables Ctrl + D
    daemon.emitSignal(
      "/org/freedesktop/portal/desktop",
      "org.freedesktop.portal.GlobalShortcuts",
      "ShortcutsChanged",
      "oa(sa{sv})",
      [
        "/sess/gs-live",
        [
          [idPc, { trigger_description: variant("s", "") }],
          [idLocked, { trigger_description: variant("s", "Shift+X") }],
        ],
      ],
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(bindingsHistory.at(-1)).toEqual({
      "Ctrl + D": "",
      "Ctrl + Alt + D": "Shift+X",
    });
    expect(failureHistory.at(-1)).toEqual([
      { shortcut: "Ctrl + D", reason: "desktop-unapproved" },
    ]);

    portal.dispose();
    dbus.close();
  });

  it("replays register() queued during configure() and keeps approved shortcuts on cancel", async () => {
    const daemon = new FakeDbusDaemon(":1.59");
    let sessSeq = 0;
    const priceCheck: ShortcutAction = {
      shortcut: "Ctrl + D",
      action: { type: "copy-item", target: "price-check" },
    };
    const f6: ShortcutAction = {
      shortcut: "F6",
      action: { type: "trigger-event", target: "read-screen" },
    };
    const idPc = shortcutPortalId(priceCheck);
    const idF6 = shortcutPortalId(f6);
    let listedF6 = "";
    let cancelNextBind = true;
    let releaseConfigureBind: (() => void) | undefined;

    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "CreateSession",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[0] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        const handle = `/sess/gs-race-${++sessSeq}`;
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [0, { session_handle: variant("s", handle) }],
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
          variantField(msg.body[1] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        const entries: DbusValue[] = [
          [idPc, { trigger_description: variant("s", "Ctrl+D") }],
        ];
        if (listedF6) {
          entries.push([idF6, { trigger_description: variant("s", listedF6) }]);
        }
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [0, { shortcuts: variant("a(sa{sv})", entries) }],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle(
      "org.freedesktop.portal.GlobalShortcuts",
      "BindShortcuts",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[3] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        if (cancelNextBind) {
          cancelNextBind = false;
          queueMicrotask(() => {
            daemon.emitSignal(
              reqPath,
              "org.freedesktop.portal.Request",
              "Response",
              "ua{sv}",
              [1, {}],
            );
          });
        } else if (!releaseConfigureBind) {
          releaseConfigureBind = () => {
            listedF6 = "F6";
            daemon.emitSignal(
              reqPath,
              "org.freedesktop.portal.Request",
              "Response",
              "ua{sv}",
              [
                0,
                {
                  shortcuts: variant("a(sa{sv})", [
                    [idPc, { trigger_description: variant("s", "Ctrl+D") }],
                    [idF6, { trigger_description: variant("s", "F6") }],
                  ]),
                },
              ],
            );
          };
        } else {
          queueMicrotask(() => {
            daemon.emitSignal(
              reqPath,
              "org.freedesktop.portal.Request",
              "Response",
              "ua{sv}",
              [0, {}],
            );
          });
        }
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle("org.freedesktop.portal.Session", "Close", () => ({}));

    const dbus = await daemon.connectClient();
    const logger = new Logger(new FakeServer());
    const portal = new GlobalShortcutsPortal(dbus, logger);

    // Cancelling BindShortcuts when adding F6 keeps already-approved Ctrl + D out of unapproved list
    const onCancel = await portal.configure([priceCheck, f6]);
    expect(onCancel).toEqual([
      { shortcut: "F6", reason: "desktop-unapproved" },
    ]);

    // Returning to the game while configure() is awaiting BindShortcuts queues register() and replays it once done
    const triggered: ShortcutAction[] = [];
    const failedHistory: Array<Array<{ shortcut: string; reason: string }>> =
      [];
    portal.setFailureListener((failed) => {
      failedHistory.push(failed);
    });
    const configTask = portal.configure([priceCheck, f6]);
    await vi.waitFor(() => {
      expect(releaseConfigureBind).toBeDefined();
    });
    expect(
      await portal.register([priceCheck, f6], (entry) => triggered.push(entry)),
    ).toBeUndefined();
    releaseConfigureBind?.();
    await configTask;
    await vi.waitFor(() => {
      expect(failedHistory.at(-1)).toEqual([]);
    });

    // The replayed active session is now live and dispatches Activated signals
    daemon.emitSignal(
      "/org/freedesktop/portal/desktop",
      "org.freedesktop.portal.GlobalShortcuts",
      "Activated",
      "ost",
      [`/sess/gs-race-${sessSeq}`, idF6, 1n],
    );
    await vi.waitFor(() => {
      expect(triggered).toEqual([f6]);
    });

    portal.dispose();
    dbus.close();
  });
});

describe("RemoteDesktopKeySender", () => {
  it("requests permission only from configure() or silent restoreIfStored(), checks focus and drops stale keys", async () => {
    const daemon = new FakeDbusDaemon(":1.60");
    const sentKeys: Array<[number, number]> = [];
    let seenRestoreToken: string | undefined;
    let startCalls = 0;
    let startCode = 0;

    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "CreateSession",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[0] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [0, { session_handle: variant("s", "/sess/rd1") }],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "SelectDevices",
      (msg) => {
        const opts = msg.body[1] as DbusDict;
        const tok = variantField(opts, "restore_token");
        seenRestoreToken = typeof tok === "string" ? tok : undefined;
        const token = dbusString(variantField(opts, "handle_token"));
        const reqPath = portalRequestPath(daemon.uniqueName, token);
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
      startCalls++;
      const token = dbusString(
        variantField(msg.body[2] as DbusDict, "handle_token"),
      );
      const reqPath = portalRequestPath(daemon.uniqueName, token);
      queueMicrotask(() => {
        daemon.emitSignal(
          reqPath,
          "org.freedesktop.portal.Request",
          "Response",
          "ua{sv}",
          [
            startCode,
            startCode === 0
              ? { restore_token: variant("s", "tok-rotated") }
              : {},
          ],
        );
      });
      return { signature: "o", body: [reqPath] };
    });
    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "NotifyKeyboardKeycode",
      (msg) => {
        sentKeys.push([Number(msg.body[2]), Number(msg.body[3])]);
        return {};
      },
    );
    let closeCalls = 0;
    daemon.handle("org.freedesktop.portal.Session", "Close", () => {
      closeCalls++;
      return {};
    });

    const dbus = await daemon.connectClient();
    const logger = new Logger(new FakeServer());
    const enc = fakeEncryption();
    const states: RemoteDesktopState[] = [];
    let gameFocused = true;

    // Without a stored token, checkStoredPermission() makes no D-Bus calls and keyTap() never prompts
    const emptyStore = new PortalTokenStore(
      path.join(tmpDir, "no-token"),
      logger,
      enc,
    );
    const firstRun = new RemoteDesktopKeySender(
      dbus,
      emptyStore,
      logger,
      undefined,
      () => gameFocused,
      (s) => states.push(s),
    );
    expect(await firstRun.checkStoredPermission()).toBe(false);
    expect(startCalls).toBe(0);
    expect(states.at(-1)).toEqual({ permissionNeeded: true });

    firstRun.keyTap(UiohookKey.C, [UiohookKey.Ctrl]);
    await firstRun.flush();
    expect(startCalls).toBe(0);
    expect(sentKeys).toEqual([]);
    expect(states.at(-1)).toEqual({ permissionNeeded: true, remind: true });

    // configure() while unfocused grants permission, saves the token and closes the session until the game focuses
    await firstRun.configure();
    expect(startCalls).toBe(1);
    expect(closeCalls).toBe(1);
    expect(firstRun.isReady).toBe(true);
    expect(states.at(-1)).toEqual({ permissionNeeded: false });
    expect(await emptyStore.load()).toEqual({ remoteDesktop: "tok-rotated" });

    // Calling configure() again when already ready is a no-op
    await firstRun.configure();
    expect(startCalls).toBe(1);

    // Focusing the game opens the portal session silently using the token; Alt+Tab closes it
    firstRun.setActive(true);
    await vi.waitFor(() => {
      expect(startCalls).toBe(2);
    });
    expect(seenRestoreToken).toBe("tok-rotated");

    // Focus check blocks key down when unfocused, but always releases keys that went down before blur
    gameFocused = false;
    firstRun.keyTap(UiohookKey.C, [UiohookKey.Ctrl]);
    firstRun.keyToggle(UiohookKey.V, "up");
    await firstRun.flush();
    expect(sentKeys).toEqual([]);

    gameFocused = true;
    firstRun.keyToggle(UiohookKey.Ctrl, "down");
    await firstRun.flush();
    gameFocused = false;
    firstRun.keyTap(UiohookKey.C);
    firstRun.keyToggle(UiohookKey.Ctrl, "up");
    await firstRun.flush();
    expect(sentKeys).toEqual([
      [29, 1],
      [29, 0],
    ]);
    sentKeys.length = 0;

    // If focus drops between modifier down and keyTap's main key down, the modifier is still released
    let focusChecks = 0;
    const focusDrop = new RemoteDesktopKeySender(
      dbus,
      emptyStore,
      logger,
      undefined,
      () => ++focusChecks === 1,
    );
    await focusDrop.checkStoredPermission();
    focusDrop.setActive(true);
    await vi.waitFor(() => {
      expect(startCalls).toBe(3);
    });
    focusDrop.keyTap(UiohookKey.C, [UiohookKey.Ctrl]);
    await focusDrop.flush();
    expect(sentKeys).toEqual([
      [29, 1],
      [29, 0],
    ]);
    await focusDrop.dispose();
    sentKeys.length = 0;

    gameFocused = true;
    firstRun.keyTap(UiohookKey.C, [UiohookKey.Ctrl]);
    firstRun.keyToggle(UiohookKey.Enter, "down");
    firstRun.keyToggle(UiohookKey.Enter, "up");
    await firstRun.flush();
    expect(sentKeys).toEqual([
      [29, 1],
      [46, 1],
      [46, 0],
      [29, 0],
      [28, 1],
      [28, 0],
    ]);

    // Losing focus to another app closes the RemoteDesktop session so KDE hides the remote control icon
    const closesBeforeBlur = closeCalls;
    firstRun.setActive(false);
    await vi.waitFor(() => {
      expect(closeCalls).toBe(closesBeforeBlur + 1);
    });
    // Key presses queued after dispose() are ignored
    firstRun.keyTap(UiohookKey.C);
    await firstRun.dispose();
    firstRun.keyTap(UiohookKey.C);
    await firstRun.flush();

    // Subsequent run checks the stored token locally without opening a session until the game focuses
    const store = new PortalTokenStore(tmpDir, logger, enc);
    await store.save({ remoteDesktop: "tok-initial" });
    const startsBeforeCheck = startCalls;
    const restored = new RemoteDesktopKeySender(dbus, store, logger);
    expect(await restored.checkStoredPermission()).toBe(true);
    expect(await restored.checkStoredPermission()).toBe(true);
    expect(startCalls).toBe(startsBeforeCheck);

    restored.setActive(true);
    await vi.waitFor(() => {
      expect(startCalls).toBe(startsBeforeCheck + 1);
    });
    expect(seenRestoreToken).toBe("tok-initial");
    expect(await store.load()).toEqual({ remoteDesktop: "tok-rotated" });

    // NotifyKeyboardKeycode failure drops the session and marks permission needed
    let failNotifyOnce = true;
    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "NotifyKeyboardKeycode",
      (msg) => {
        if (failNotifyOnce) {
          failNotifyOnce = false;
          return { errorName: "org.freedesktop.DBus.Error.UnknownObject" };
        }
        sentKeys.push([Number(msg.body[2]), Number(msg.body[3])]);
        return {};
      },
    );
    restored.keyTap(UiohookKey.C);
    await restored.flush();
    expect(restored.isReady).toBe(false);
    await restored.dispose();

    // Denied configure() logs a warning and keeps permissionNeeded true
    startCode = 1;
    const deniedStates: RemoteDesktopState[] = [];
    const deniedSender = new RemoteDesktopKeySender(
      dbus,
      store,
      logger,
      undefined,
      () => true,
      (s) => deniedStates.push(s),
    );
    await deniedSender.configure();
    expect(deniedSender.isReady).toBe(false);
    expect(deniedStates.at(-1)).toEqual({ permissionNeeded: true });
    expect(logger.history).toContain(
      "warn [Wayland] RemoteDesktop keyboard permission was denied",
    );
    await deniedSender.dispose();

    // Token save failure logs a warning without losing the opened session
    startCode = 0;
    const failingStore = new PortalTokenStore(tmpDir, logger, enc);
    failingStore.save = async (_tokens: PortalTokens) => {
      throw new Error("disk full");
    };
    const senderSaveFail = new RemoteDesktopKeySender(
      dbus,
      failingStore,
      logger,
    );
    await senderSaveFail.configure();
    expect(senderSaveFail.isReady).toBe(true);
    expect(logger.history).toContain(
      "warn [Wayland] Failed to save RemoteDesktop restore token: disk full",
    );
    await senderSaveFail.dispose();

    // Calling dispose() while configure() is awaiting user approval closes the late session
    const closedLate: string[] = [];
    let releaseStart: (() => void) | undefined;
    daemon.handle("org.freedesktop.portal.Session", "Close", (msg) => {
      closedLate.push(String(msg.path));
      return {};
    });
    daemon.handle("org.freedesktop.portal.RemoteDesktop", "Start", (msg) => {
      const token = dbusString(
        variantField(msg.body[2] as DbusDict, "handle_token"),
      );
      const reqPath = portalRequestPath(daemon.uniqueName, token);
      releaseStart = () => {
        daemon.emitSignal(
          reqPath,
          "org.freedesktop.portal.Request",
          "Response",
          "ua{sv}",
          [0, { restore_token: variant("s", "tok-late") }],
        );
      };
      return { signature: "o", body: [reqPath] };
    });
    const senderDisposedMidPrompt = new RemoteDesktopKeySender(
      dbus,
      store,
      logger,
    );
    const configPromise = senderDisposedMidPrompt.configure();
    await vi.waitFor(() => {
      expect(releaseStart).toBeDefined();
    });
    await senderDisposedMidPrompt.dispose();
    releaseStart?.();
    await configPromise;
    expect(closedLate).toContain("/sess/rd1");

    // Keys delayed past maxKeyAgeMs while opening are dropped instead of firing late input
    let releaseDelayedStart: (() => void) | undefined;
    daemon.handle("org.freedesktop.portal.RemoteDesktop", "Start", (msg) => {
      const token = dbusString(
        variantField(msg.body[2] as DbusDict, "handle_token"),
      );
      const reqPath = portalRequestPath(daemon.uniqueName, token);
      releaseDelayedStart = () => {
        daemon.emitSignal(
          reqPath,
          "org.freedesktop.portal.Request",
          "Response",
          "ua{sv}",
          [0, { restore_token: variant("s", "tok-after-prompt") }],
        );
      };
      return { signature: "o", body: [reqPath] };
    });
    const senderStale = new RemoteDesktopKeySender(
      dbus,
      store,
      logger,
      undefined,
      () => true,
      undefined,
      15,
    );
    const keysBeforeStale = sentKeys.length;
    senderStale.setActive(true);
    const staleOpen = senderStale.configure();
    senderStale.keyTap(UiohookKey.C);
    await vi.waitFor(() => {
      expect(releaseDelayedStart).toBeDefined();
    });
    await new Promise((resolve) => setTimeout(resolve, 25));
    releaseDelayedStart?.();
    await staleOpen;
    await senderStale.flush();
    expect(sentKeys.length).toBe(keysBeforeStale);
    // Next user press immediately uses the opened session
    senderStale.keyTap(UiohookKey.C);
    await senderStale.flush();
    expect(sentKeys.length).toBe(keysBeforeStale + 2);

    // Closing the session while Ctrl is still held sends Ctrl up before Session.Close,
    // and a late release after close does not emit permissionNeeded
    const releaseOrder: string[] = [];
    const closeStates: RemoteDesktopState[] = [];
    daemon.handle("org.freedesktop.portal.RemoteDesktop", "Start", (msg) => {
      const token = dbusString(
        variantField(msg.body[2] as DbusDict, "handle_token"),
      );
      const reqPath = portalRequestPath(daemon.uniqueName, token);
      queueMicrotask(() => {
        daemon.emitSignal(
          reqPath,
          "org.freedesktop.portal.Request",
          "Response",
          "ua{sv}",
          [0, { restore_token: variant("s", "tok-release") }],
        );
      });
      return { signature: "o", body: [reqPath] };
    });
    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "NotifyKeyboardKeycode",
      (msg) => {
        releaseOrder.push(
          `key:${msg.body[2] as number}:${msg.body[3] as number}`,
        );
        return { signature: "", body: [] };
      },
    );
    daemon.handle("org.freedesktop.portal.Session", "Close", () => {
      releaseOrder.push("close");
      return { signature: "", body: [] };
    });
    const senderRelease = new RemoteDesktopKeySender(
      dbus,
      store,
      logger,
      undefined,
      () => true,
      (state) => closeStates.push(state),
    );
    senderRelease.setActive(true);
    await senderRelease.checkStoredPermission();
    senderRelease.keyToggle(UiohookKey.Ctrl, "down");
    await senderRelease.flush();
    senderRelease.setActive(false);
    await vi.waitFor(() => {
      expect(releaseOrder).toContain("close");
    });
    expect(releaseOrder).toEqual(["key:29:1", "key:29:0", "close"]);
    closeStates.length = 0;
    senderRelease.keyToggle(UiohookKey.Ctrl, "up");
    await senderRelease.flush();
    expect(closeStates).toEqual([]);

    // Losing focus after a modifier goes down releases the modifier without pressing the main key,
    // and a failed release during session close is logged while still closing the session
    let focusedMidTap = true;
    let failRelease = false;
    const midTapOrder: string[] = [];
    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "NotifyKeyboardKeycode",
      (msg) => {
        const key = msg.body[2] as number;
        const state = msg.body[3] as number;
        if (failRelease && state === 0) {
          return {
            errorName: "org.freedesktop.DBus.Error.Failed",
            errorMessage: "session gone",
          };
        }
        midTapOrder.push(`key:${key}:${state}`);
        if (key === 29 && state === 1) focusedMidTap = false;
        return { signature: "", body: [] };
      },
    );
    daemon.handle("org.freedesktop.portal.Session", "Close", () => {
      midTapOrder.push("close");
      return { signature: "", body: [] };
    });
    const senderMidTap = new RemoteDesktopKeySender(
      dbus,
      store,
      logger,
      undefined,
      () => focusedMidTap,
    );
    senderMidTap.setActive(true);
    await senderMidTap.checkStoredPermission();
    senderMidTap.keyTap(UiohookKey.C, [UiohookKey.Ctrl]);
    await senderMidTap.flush();
    expect(midTapOrder).toEqual(["key:29:1", "key:29:0"]);

    focusedMidTap = true;
    midTapOrder.length = 0;
    senderMidTap.keyToggle(UiohookKey.Ctrl, "down");
    await senderMidTap.flush();
    failRelease = true;
    await senderMidTap.dispose();
    expect(midTapOrder).toEqual(["key:29:1", "close"]);
    expect(logger.history).toContain(
      "warn [Wayland] Cannot release key 29: org.freedesktop.DBus.Error.Failed: session gone",
    );

    // pressKeysToCopyItemText runs atomically: if Ctrl down is dropped, C is never sent;
    // when Ctrl down succeeds, Ctrl up waits at least 10 ms after C up inside the queue even if focus leaves
    let copyFocused = false;
    const copyEvents: Array<{ key: number; state: number; at: number }> = [];
    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "NotifyKeyboardKeycode",
      (msg) => {
        const key = msg.body[2] as number;
        const state = msg.body[3] as number;
        copyEvents.push({ key, state, at: Date.now() });
        if (key === 46 && state === 0) copyFocused = false;
        return { signature: "", body: [] };
      },
    );
    const senderCopy = new RemoteDesktopKeySender(
      dbus,
      store,
      logger,
      undefined,
      () => {
        const current = copyFocused;
        // Focus flipping true right after Ctrl down is rejected must not let bare C slip through
        if (!current) copyFocused = true;
        return current;
      },
    );
    senderCopy.setActive(true);
    await senderCopy.checkStoredPermission();
    pressKeysToCopyItemText([], senderCopy);
    await senderCopy.flush();
    expect(copyEvents).toEqual([]);

    copyFocused = true;
    pressKeysToCopyItemText([], senderCopy);
    await senderCopy.flush();
    expect(copyEvents.map((e) => `${e.key}:${e.state}`)).toEqual([
      "29:1",
      "46:1",
      "46:0",
      "29:0",
    ]);
    expect(copyEvents[3].at - copyEvents[2].at).toBeGreaterThanOrEqual(8);

    // Consecutive keyTap combos (such as Ctrl+F then Ctrl+V in stash search) keep a 50 ms gap and 10 ms mod hold
    copyEvents.length = 0;
    copyFocused = true;
    senderCopy.keyTap(UiohookKey.F, [UiohookKey.Ctrl]);
    senderCopy.keyTap(UiohookKey.V, [UiohookKey.Ctrl]);
    await senderCopy.flush();
    expect(copyEvents.map((e) => `${e.key}:${e.state}`)).toEqual([
      "29:1",
      "33:1",
      "33:0",
      "29:0",
      "29:1",
      "47:1",
      "47:0",
      "29:0",
    ]);
    expect(copyEvents[3].at - copyEvents[2].at).toBeGreaterThanOrEqual(8);
    expect(copyEvents[4].at - copyEvents[3].at).toBeGreaterThanOrEqual(40);
    await senderCopy.dispose();

    await senderRelease.dispose();
    await senderStale.dispose();

    // Rapid focus -> blur -> focus while Start is still pending keeps the session active and delivers keys
    let releaseRapidStart: (() => void) | undefined;
    const rapidKeys: Array<[number, number]> = [];
    let rapidCloses = 0;
    daemon.handle("org.freedesktop.portal.RemoteDesktop", "Start", (msg) => {
      const token = dbusString(
        variantField(msg.body[2] as DbusDict, "handle_token"),
      );
      const reqPath = portalRequestPath(daemon.uniqueName, token);
      releaseRapidStart = () => {
        daemon.emitSignal(
          reqPath,
          "org.freedesktop.portal.Request",
          "Response",
          "ua{sv}",
          [0, { restore_token: variant("s", "tok-rapid") }],
        );
      };
      return { signature: "o", body: [reqPath] };
    });
    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "NotifyKeyboardKeycode",
      (msg) => {
        rapidKeys.push([msg.body[2] as number, msg.body[3] as number]);
        return {};
      },
    );
    daemon.handle("org.freedesktop.portal.Session", "Close", () => {
      rapidCloses++;
      return {};
    });
    const senderRapid = new RemoteDesktopKeySender(
      dbus,
      store,
      logger,
      undefined,
      () => true,
    );
    await senderRapid.checkStoredPermission();
    senderRapid.setActive(true);
    await vi.waitFor(() => {
      expect(releaseRapidStart).toBeDefined();
    });
    senderRapid.setActive(false);
    senderRapid.setActive(true);
    senderRapid.keyTap(UiohookKey.C);
    releaseRapidStart?.();
    await senderRapid.flush();
    expect(rapidCloses).toBe(0);
    expect(rapidKeys).toEqual([
      [46, 1],
      [46, 0],
    ]);
    await senderRapid.dispose();

    // SelectDevices error and CreateSession errors are logged, unmapped keys ignored
    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "SelectDevices",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[1] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [2, {}],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    const sender3 = new RemoteDesktopKeySender(dbus, emptyStore, logger);
    sender3.keyTap(UiohookKey.Q);
    sender3.keyTap(UiohookKey.Space);
    sender3.keyTap(999999);
    sender3.keyToggle(999999, "down");
    await sender3.configure();
    expect(logger.history).toContain(
      "warn [Wayland] RemoteDesktop session failed: RemoteDesktop SelectDevices failed (2)",
    );
    await sender3.dispose();

    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "CreateSession",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[0] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
        queueMicrotask(() => {
          daemon.emitSignal(
            reqPath,
            "org.freedesktop.portal.Request",
            "Response",
            "ua{sv}",
            [2, {}],
          );
        });
        return { signature: "o", body: [reqPath] };
      },
    );
    const sender4 = new RemoteDesktopKeySender(dbus, emptyStore, logger);
    await sender4.configure();
    expect(logger.history).toContain(
      "warn [Wayland] RemoteDesktop session failed: RemoteDesktop CreateSession failed (2)",
    );
    await sender4.dispose();

    daemon.handle(
      "org.freedesktop.portal.RemoteDesktop",
      "CreateSession",
      (msg) => {
        const token = dbusString(
          variantField(msg.body[0] as DbusDict, "handle_token"),
        );
        const reqPath = portalRequestPath(daemon.uniqueName, token);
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
    const sender5 = new RemoteDesktopKeySender(dbus, emptyStore, logger);
    await sender5.configure();
    expect(logger.history).toContain(
      "warn [Wayland] RemoteDesktop session failed: RemoteDesktop returned no session handle",
    );
    await sender5.dispose();
    dbus.close();
  });
});
