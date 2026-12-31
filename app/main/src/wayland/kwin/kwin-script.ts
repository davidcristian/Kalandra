import fs from "node:fs/promises";
import path from "node:path";
import type { DbusClient } from "../dbus-client";
import { removeKwinScriptDir } from "./kwin-types";

/** Generates and loads the KWin 6 JavaScript watcher that bridges Wayland window state and cursor position over D-Bus. */

export const KWIN_OVERLAY_TITLE = "Kalandra Wayland Overlay";
export const KWIN_PLUGIN_NAME = "kalandra-wayland-overlay";
export const KWIN_BRIDGE_PATH = "/KalandraKwin";
export const KWIN_BRIDGE_IFACE = "io.github.davidcristian.kalandra.KwinBridge";

const KWIN_DEST = "org.kde.KWin";
const KWIN_SCRIPTING_PATH = "/Scripting";
const KWIN_SCRIPTING_IFACE = "org.kde.kwin.Scripting";
const KWIN_SCRIPT_IFACE = "org.kde.kwin.Script";

export interface KwinScriptParams {
  busName: string;
  objectPath: string;
  iface: string;
  targetTitle: string;
  overlayTitle: string;
}

/** Builds a self-contained KWin 6 script that pushes window/cursor events and executes overlay commands. */
export function buildKwinScript(params: KwinScriptParams): string {
  const cfg = JSON.stringify(params);
  return `(function () {
  const cfg = ${cfg};
  let gameWin = null;
  let overlayWin = null;
  let portalPrompt = false;
  let stopped = false;
  let lastCursorMs = 0;
  // KWin does not run callDBus callbacks on failure (such as SIGKILL), so stop if NextCommand stays silent past 35 s
  const watchdog = typeof QTimer === "function" ? new QTimer() : null;

  function stopScript() {
    stopped = true;
    if (watchdog) watchdog.stop();
  }

  if (watchdog) {
    watchdog.interval = 35000;
    watchdog.singleShot = true;
    watchdog.timeout.connect(stopScript);
  }

  function report(event) {
    if (stopped) return;
    callDBus(cfg.busName, cfg.objectPath, cfg.iface, "Report", JSON.stringify(event));
  }

  function rectOf(w) {
    if (!w) return null;
    const g = w.clientGeometry || w.frameGeometry;
    if (!g) return null;
    return { x: Math.round(g.x), y: Math.round(g.y), width: Math.round(g.width), height: Math.round(g.height) };
  }

  function cursorOf() {
    if (!workspace.cursorPos) return null;
    return { x: Math.round(workspace.cursorPos.x), y: Math.round(workspace.cursorPos.y) };
  }

  function styleOverlay(bounds) {
    if (!overlayWin) return;
    overlayWin.keepAbove = true;
    overlayWin.skipTaskbar = true;
    overlayWin.skipPager = true;
    overlayWin.skipSwitcher = true;
    if (bounds && bounds.width > 0 && bounds.height > 0) overlayWin.frameGeometry = bounds;
  }

  function raisePortalDialog(w) {
    if (!portalPrompt || !w) return;
    if (String(w.resourceClass || "") !== "xdg-desktop-portal-kde") return;
    w.keepAbove = true;
    workspace.activeWindow = w;
  }

  function onGameGeometry() {
    if (stopped || !gameWin) return;
    const bounds = rectOf(gameWin);
    if (!bounds) return;
    styleOverlay(bounds);
    report({ type: "bounds", bounds });
  }

  function attachGame(w) {
    if (gameWin === w) return;
    gameWin = w;
    if (w.frameGeometryChanged) w.frameGeometryChanged.connect(onGameGeometry);
    if (w.clientGeometryChanged) w.clientGeometryChanged.connect(onGameGeometry);
    if (w.fullScreenChanged) w.fullScreenChanged.connect(onGameGeometry);
    const bounds = rectOf(w);
    const isActive = workspace.activeWindow === w;
    styleOverlay(bounds);
    report({ type: "attach", bounds, cursor: cursorOf(), fullScreen: Boolean(w.fullScreen) });
    report({ type: "debug", message: "attachGame cls=" + String(w.resourceClass || "") + " name=" + String(w.resourceName || "") });
    if (isActive) report({ type: "active", game: true, overlay: false, bounds, cursor: cursorOf() });
  }

  function attachOverlay(w) {
    if (overlayWin === w) return;
    overlayWin = w;
    styleOverlay(rectOf(gameWin));
    report({ type: "overlay" });
    if (gameWin) {
      report({ type: "debug", message: "layers ov=" + w.layer + " gm=" + gameWin.layer + " fs=" + Boolean(gameWin.fullScreen) });
    }
  }

  function isSteamUi(w) {
    const cls = String(w.resourceClass || "").toLowerCase();
    const name = String(w.resourceName || "").toLowerCase();
    return cls === "steam" || cls === "steamwebhelper" || name === "steam" || name === "steamwebhelper";
  }

  function inspectWindow(w) {
    if (!w) return;
    raisePortalDialog(w);
    if (isSteamUi(w)) {
      if (w === gameWin) { gameWin = null; report({ type: "detach" }); }
      return;
    }
    const title = String(w.caption || "");
    if (title === cfg.targetTitle) attachGame(w);
    else if (title === cfg.overlayTitle) attachOverlay(w);
  }

  function watchWindow(w) {
    if (!w) return;
    inspectWindow(w);
    if (w.captionChanged) w.captionChanged.connect(function () { if (!stopped) inspectWindow(w); });
    if (w.windowClassChanged) w.windowClassChanged.connect(function () { if (!stopped) inspectWindow(w); });
  }

  function onWindowRemoved(w) {
    if (stopped) return;
    if (w === gameWin) { gameWin = null; report({ type: "detach" }); }
    else if (w === overlayWin) overlayWin = null;
  }

  function onWindowActivated(w) {
    if (stopped) return;
    if (w) inspectWindow(w);
    const isGame = Boolean(gameWin && w === gameWin);
    const isOverlay = Boolean(overlayWin && w === overlayWin);
    report({ type: "active", game: isGame, overlay: isOverlay, bounds: rectOf(gameWin), cursor: cursorOf() });
  }

  function onCursorChanged() {
    if (stopped) return;
    const active = workspace.activeWindow;
    if (!active || (active !== gameWin && active !== overlayWin)) return;
    const now = Date.now();
    if (now - lastCursorMs < 16) return;
    lastCursorMs = now;
    const pos = cursorOf();
    if (pos) report({ type: "cursor", x: pos.x, y: pos.y });
  }

  function handleCommand(cmd) {
    if (cmd.op === "noop") return;
    if (cmd.op === "stop") {
      stopScript();
      return;
    }
    if (cmd.op === "portal-prompt") {
      portalPrompt = Boolean(cmd.active);
      if (portalPrompt) {
        const list = workspace.windowList();
        for (let i = 0; i < list.length; i++) raisePortalDialog(list[i]);
      }
    } else if (cmd.op === "place") {
      styleOverlay(cmd.bounds || rectOf(gameWin));
    } else if (cmd.op === "focus-overlay" && overlayWin) {
      styleOverlay(rectOf(gameWin));
      workspace.activeWindow = overlayWin;
    } else if (cmd.op === "focus-game" && gameWin) {
      workspace.activeWindow = gameWin;
    }
  }

  function pollCommand() {
    if (stopped) return;
    if (watchdog) watchdog.start();
    callDBus(cfg.busName, cfg.objectPath, cfg.iface, "NextCommand", function (raw) {
      if (stopped) return;
      if (!raw) {
        stopScript();
        return;
      }
      try {
        handleCommand(JSON.parse(String(raw)));
      } catch (_err) {
        // Ignore malformed command payloads
      }
      if (!stopped) pollCommand();
    });
  }

  const existing = workspace.windowList();
  for (let i = 0; i < existing.length; i++) watchWindow(existing[i]);
  workspace.windowAdded.connect(watchWindow);
  workspace.windowRemoved.connect(onWindowRemoved);
  workspace.windowActivated.connect(onWindowActivated);
  if (workspace.cursorPosChanged) workspace.cursorPosChanged.connect(onCursorChanged);
  pollCommand();
})();
`;
}

/** Unloads any previously registered Kalandra KWin script plugin. */
export async function unloadKwinScript(dbus: DbusClient): Promise<boolean> {
  try {
    await dbus.call(
      KWIN_DEST,
      KWIN_SCRIPTING_PATH,
      KWIN_SCRIPTING_IFACE,
      "unloadScript",
      "s",
      [KWIN_PLUGIN_NAME],
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Writes the watcher script to a private temporary directory and starts it in KWin. Returns the directory path so the
 * caller removes it only after KWin's async `QtConcurrent` loader has started the script (or on dispose).
 */
export async function loadKwinScript(
  dbus: DbusClient,
  tempDir: string,
  targetTitle: string,
): Promise<string> {
  await unloadKwinScript(dbus);
  const script = buildKwinScript({
    busName: dbus.uniqueName,
    objectPath: KWIN_BRIDGE_PATH,
    iface: KWIN_BRIDGE_IFACE,
    targetTitle,
    overlayTitle: KWIN_OVERLAY_TITLE,
  });
  const scriptDir = await fs.mkdtemp(path.join(tempDir, "kalandra-kwin-"));
  const scriptPath = path.join(scriptDir, "script.js");
  try {
    await fs.writeFile(scriptPath, script, { mode: 0o600 });
    const [id] = await dbus.call(
      KWIN_DEST,
      KWIN_SCRIPTING_PATH,
      KWIN_SCRIPTING_IFACE,
      "loadScript",
      "ss",
      [scriptPath, KWIN_PLUGIN_NAME],
    );
    const scriptId = Number(id);
    if (scriptId < 0) throw new Error(`KWin rejected script (${scriptId})`);
    await dbus.call(
      KWIN_DEST,
      `/Scripting/Script${scriptId}`,
      KWIN_SCRIPT_IFACE,
      "run",
    );
    return scriptDir;
  } catch (error) {
    await removeKwinScriptDir(scriptDir);
    throw error;
  }
}
