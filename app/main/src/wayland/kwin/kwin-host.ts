import type { Point, Rectangle } from "electron";
import { EventEmitter } from "node:events";
import os from "node:os";
import type { Logger } from "../../RemoteLogger";
import type { PointerEvent } from "../../shortcuts/input-backend";
import type { WaylandCompositorHost } from "../compositor-host";
import type { DbusClient } from "../dbus-client";
import { dbusString } from "../dbus-wire";
import { waylandDebug } from "../portal-request";
import * as kwinRules from "./kwin-rules";
import * as kwinScript from "./kwin-script";
import * as kwinTypes from "./kwin-types";

export type KwinWindow = kwinTypes.KwinWindow;

// Below Qt D-Bus's 25 s default call timeout so KWin's NextCommand long-poll never expires
const POLL_HEARTBEAT_MS = 15_000;
// Proton/Wine creates the game window at a temporary size before switching to fullscreen; wait for geometry to settle
const ATTACH_SETTLE_MS = 750;

/**
 * Overlay host and pointer tracker for KDE Plasma 6 (KWin Wayland). Loads a transient KWin script over D-Bus
 * and exchanges window/cursor events and focus/placement commands via `callDBus`.
 */
export class KwinOverlayHost implements WaylandCompositorHost {
  readonly events = new EventEmitter();
  readonly usesLogicalCoords = true;
  readonly reportsModifiers = false;
  readonly windowOpts = kwinTypes.KWIN_OVERLAY_WINDOW_OPTS;

  private _bounds: Rectangle = { ...kwinTypes.EMPTY_BOUNDS };
  private _targetHasFocus = false;
  private _cursorPos: Point = { x: 0, y: 0 };
  private interactable = false;
  private portalPromptDepth = 0;
  private window?: KwinWindow;
  private moveListener?: (e: PointerEvent) => void;
  private readonly commands: kwinTypes.KwinCommandChannel;
  private readonly focusWaiter: kwinTypes.TargetFocusWaiter;
  private readonly scriptDir = new kwinTypes.KwinScriptDir();
  private scriptLoaded = false;
  private ruleManaged = false;
  private setupPending: Promise<void> | null = null;
  private attachTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(
    private readonly dbus: DbusClient,
    private readonly logger: Pick<Logger, "write">,
    private readonly tempDir: string = os.tmpdir(),
    heartbeatMs: number = POLL_HEARTBEAT_MS,
    private readonly rulesPath: string = kwinRules.kwinRulesPath(),
    private readonly attachSettleMs: number = ATTACH_SETTLE_MS,
    focusWaitMs = 500,
  ) {
    this.commands = new kwinTypes.KwinCommandChannel(heartbeatMs);
    this.focusWaiter = new kwinTypes.TargetFocusWaiter(focusWaitMs);
    const p = kwinScript.KWIN_BRIDGE_PATH;
    const iface = kwinScript.KWIN_BRIDGE_IFACE;
    this.dbus.exportMethod(p, iface, "Report", (msg) => {
      this.scriptDir.markRunning();
      this.handleReport(dbusString(msg.body[0]));
      return undefined;
    });
    this.dbus.exportMethod(p, iface, "NextCommand", async () => {
      this.scriptDir.markRunning();
      const cmd = JSON.stringify(await this.commands.next());
      return { signature: "s", body: [cmd] };
    });
  }

  get targetBounds(): Rectangle {
    return this._bounds;
  }

  get targetHasFocus(): boolean {
    return this._targetHasFocus;
  }

  get cursorPos(): Point {
    return {
      x: this._cursorPos.x - this._bounds.x,
      y: this._cursorPos.y - this._bounds.y,
    };
  }

  attachByTitle(window: KwinWindow | undefined, title: string): void {
    this.window = window;
    if (window) {
      window.setTitle(kwinScript.KWIN_OVERLAY_TITLE);
      // Keep the Wayland title constant so index.html's <title> cannot hide the overlay from the KWin script
      window.on?.("page-title-updated", (event) => {
        event.preventDefault();
      });
      window.setFocusable(false);
      window.setIgnoreMouseEvents(true);
    }
    const ruleTask = kwinRules
      .ensureKwinOverlayRule(this.dbus, this.logger, this.rulesPath)
      .then((added) => {
        this.ruleManaged = added;
      });
    const scriptTask = kwinScript
      .loadKwinScript(this.dbus, this.tempDir, title)
      .then((dir) => {
        this.scriptLoaded = true;
        this.scriptDir.set(dir);
        this.logger.write(`info [Wayland] KWin script attached for "${title}"`);
      })
      .catch((error: unknown) => {
        const msg = error instanceof Error ? error.message : String(error);
        this.logger.write(`error [Wayland] Cannot load KWin script: ${msg}`);
      });
    this.setupPending = Promise.all([ruleTask, scriptTask]).then(() => {});
  }

  activateOverlay(): void {
    this.interactable = true;
    this.focusWaiter.settle(false);
    this.dbg("activateOverlay");
    if (this.window) {
      this.window.setTitle(kwinScript.KWIN_OVERLAY_TITLE);
      this.window.setFocusable(true);
      this.window.setIgnoreMouseEvents(false);
      this.window.show();
    }
    this.commands.send({ op: "focus-overlay" });
  }

  focusTarget(): void {
    this.interactable = false;
    if (!this._targetHasFocus) this.focusWaiter.request();
    this.dbg("focusTarget");
    if (this.window) {
      this.window.setIgnoreMouseEvents(true);
      this.window.setFocusable(false);
    }
    this.commands.send({ op: "focus-game" });
  }

  async waitForTargetFocus(): Promise<boolean> {
    return this._targetHasFocus || (await this.focusWaiter.wait());
  }

  /** Tells KWin whether a portal permission dialog may open so it raises it above the game and hides the overlay. */
  setPortalPrompt(active: boolean): void {
    const delta = active ? 1 : -1;
    this.portalPromptDepth = Math.max(0, this.portalPromptDepth + delta);
    const prompting = this.portalPromptDepth > 0;
    if (prompting && this.window) {
      this.window.setIgnoreMouseEvents(true);
      if (this.window.hideFully) this.window.hideFully();
      else this.window.hide();
    } else if (!prompting && this._targetHasFocus) {
      this.showOverlayInactive();
    }
    this.commands.send({ op: "portal-prompt", active: prompting });
  }

  start(onMove: (e: PointerEvent) => void): void {
    this.moveListener = onMove;
  }

  stop(): void {
    this.moveListener = undefined;
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.focusWaiter.settle(false);
    this.clearAttachTimer();
    this.stop();
    this.commands.close();
    if (this.setupPending) await this.setupPending;
    this.setupPending = null;
    await this.scriptDir.cleanup();
    if (this.ruleManaged) {
      this.ruleManaged = false;
      await kwinRules.removeKwinOverlayRule(this.dbus, this.rulesPath);
    }
    if (!this.scriptLoaded) return;
    this.scriptLoaded = false;
    await kwinScript.unloadKwinScript(this.dbus);
  }

  private dbg(msg: string): void {
    waylandDebug(this.logger, msg);
  }

  private handleReport(raw: string): void {
    const event = kwinTypes.parseKwinReport(raw);
    if (!event) return;
    if (event.cursor) this._cursorPos = event.cursor;
    if (event.type === "attach") {
      if (event.bounds) this._bounds = event.bounds;
      this.dbg(`attach fs=${Boolean(event.fullScreen)}`);
      this.scheduleAttach();
      return;
    }
    if (event.bounds) this.updateBounds(event.bounds);
    if (event.type === "cursor" && event.x != null && event.y != null) {
      this._cursorPos = { x: event.x, y: event.y };
      this.moveListener?.(this.cursorPos);
    } else if (event.type === "overlay") {
      this.logger.write("info [Wayland] KWin overlay window attached");
    } else if (event.type === "debug" && event.message) {
      this.dbg(`kwin: ${event.message}`);
    } else if (event.type === "detach") {
      this.clearAttachTimer();
      this._targetHasFocus = false;
      this.interactable = false;
      this.focusWaiter.settle(false);
      this.events.emit("blur");
      this.events.emit("detach");
    } else if (event.type === "bounds" && event.bounds) {
      if (this.attachTimer) this.scheduleAttach();
      else this.events.emit("moveresize", event.bounds);
    } else if (event.type === "active") {
      this.handleActive(Boolean(event.game), Boolean(event.overlay));
    }
  }

  private scheduleAttach(): void {
    this.clearAttachTimer();
    if (this.attachSettleMs <= 0) {
      this.finishAttach();
      return;
    }
    this.attachTimer = setTimeout(() => {
      this.attachTimer = null;
      this.finishAttach();
    }, this.attachSettleMs);
    this.attachTimer.unref();
  }

  private clearAttachTimer(): void {
    if (this.attachTimer) clearTimeout(this.attachTimer);
    this.attachTimer = null;
  }

  private finishAttach(): void {
    if (this.disposed) return;
    this.updateBounds(this._bounds);
    this.showOverlayInactive();
    this.events.emit("attach", { hasAccess: true });
  }

  private handleActive(isGame: boolean, isOverlay: boolean): void {
    this.dbg(`active g=${isGame} o=${isOverlay} i=${this.interactable}`);
    if (isOverlay && !this.interactable) {
      // Wayland compositors can focus a newly mapped window; keep it click-through and return focus to the game
      this.focusTarget();
      return;
    }
    this._targetHasFocus = isGame;
    if (isGame) {
      this.focusWaiter.settle(true);
      if (!this.attachTimer) this.showOverlayInactive();
      this.events.emit("focus");
    } else {
      if (!isOverlay) this.focusWaiter.settle(false);
      if (this.window && !isOverlay) {
        this.window.setIgnoreMouseEvents(true);
        this.window.setFocusable(false);
        this.window.hide();
      }
      this.events.emit("blur", { overlay: isOverlay });
    }
  }

  private updateBounds(bounds: Rectangle): void {
    this._bounds = bounds;
    if (this.attachTimer || bounds.width <= 0 || bounds.height <= 0) return;
    this.window?.setBounds(bounds);
    this.commands.send({ op: "place", bounds });
  }

  private showOverlayInactive(): void {
    if (!this.window || this.portalPromptDepth > 0) return;
    this.dbg(`show vis=${this.window.isVisible()} w=${this._bounds.width}`);
    this.window.setTitle(kwinScript.KWIN_OVERLAY_TITLE);
    this.window.setFocusable(false);
    this.window.setIgnoreMouseEvents(true);
    if (!this.window.isVisible()) this.window.showInactive();
    // Apply empty input region again after mapping so Wayland never intercepts pointer input
    this.window.setIgnoreMouseEvents(true);
    if (this._bounds.width > 0 && this._bounds.height > 0) {
      this.commands.send({ op: "place", bounds: this._bounds });
    }
  }
}
