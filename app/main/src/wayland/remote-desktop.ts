import type { Logger } from "../RemoteLogger";
import { wait } from "../shortcuts/HostClipboard";
import type { KeySender } from "../shortcuts/input-backend";
import type { DbusClient } from "./dbus-client";
import { uiohookToEvdev } from "./evdev-keys";
import {
  closePortalSession,
  createRemoteDesktopSession,
  notifyRemoteDesktopKey,
  PORTAL_REQUEST_IFACE,
  startRemoteDesktopKeyboard,
  variantField,
  waylandDebug,
} from "./portal-request";
import type { PortalTokenStore } from "./portal-tokens";

const MAX_KEY_AGE_MS = 1_000;
// Proton/Wayland needs a brief hold before releasing modifiers and a gap between consecutive combos (e.g. Ctrl+F then Ctrl+V)
const MOD_RELEASE_MS = 10;
const TAP_GAP_MS = 50;

export interface RemoteDesktopState {
  permissionNeeded: boolean;
  remind?: boolean;
}

/**
 * Injects keyboard events through `org.freedesktop.portal.RemoteDesktop` (keyboard only, with encrypted
 * `restore_token`). Permission is requested only from Settings (`configure()`), and the portal session is kept
 * open only while the game or overlay is active.
 */
export class RemoteDesktopKeySender implements KeySender {
  readonly atomicCopyKeys = true;
  private sessionHandle: string | null = null;
  private memoryToken: string | null = null;
  private readonly pressedKeys = new Set<number>();
  private active = false;
  private opening: Promise<string | null> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private lastTapAt = 0;
  private tokenSeq = 1;
  private matchReady = false;
  private disposed = false;

  constructor(
    private readonly dbus: DbusClient,
    private readonly tokens: PortalTokenStore,
    private readonly logger: Pick<Logger, "write">,
    private readonly onPrompt: (active: boolean) => void = () => {},
    private readonly isGameFocused: () => boolean | Promise<boolean> = () =>
      true,
    private readonly onStateChange?: (state: RemoteDesktopState) => void,
    private readonly maxKeyAgeMs = MAX_KEY_AGE_MS,
  ) {}

  get isReady(): boolean {
    return this.sessionHandle !== null || this.memoryToken !== null;
  }

  /** Checks for a stored encrypted `restore_token` locally without opening a portal session. */
  async checkStoredPermission(): Promise<boolean> {
    if (this.sessionHandle || this.memoryToken) return true;
    const stored = await this.tokens.load();
    if (!stored.remoteDesktop) {
      this.onStateChange?.({ permissionNeeded: true });
      return false;
    }
    this.memoryToken = stored.remoteDesktop;
    this.onStateChange?.({ permissionNeeded: false });
    if (this.active) void this.openOnce(this.memoryToken, false);
    return true;
  }

  /** Opens the portal session when the game becomes active and closes it when focus leaves to another app. */
  setActive(active: boolean): void {
    if (this.disposed || this.active === active) return;
    this.active = active;
    if (active) {
      if (!this.sessionHandle && this.memoryToken) {
        void this.openOnce(this.memoryToken, false);
      }
      return;
    }
    // Keep the in-memory session open until exit when no restore_token was issued
    if (!this.memoryToken) return;
    void this.closeCurrentSession();
  }

  /** Explicitly requests keyboard-only RemoteDesktop permission from Settings, Hotkeys. */
  async configure(): Promise<void> {
    if (this.disposed || this.isReady) return;
    const token = this.memoryToken ?? (await this.tokens.load()).remoteDesktop;
    const handle = await this.openOnce(token, true);
    if (handle && !this.active && this.memoryToken) {
      await this.closeCurrentSession();
    }
  }

  keyTap(keycode: number, modifiers: number[] = [], releaseDelayMs = 0): void {
    const evdev = uiohookToEvdev(keycode);
    if (evdev === undefined) return;
    const modEvdevs = modifiers
      .map((m) => uiohookToEvdev(m))
      .filter((m): m is number => m !== undefined);
    this.enqueue(async (handle) => {
      const gap = TAP_GAP_MS - (Date.now() - this.lastTapAt);
      if (this.lastTapAt > 0 && gap > 0) await wait(gap);
      const pressedMods: number[] = [];
      for (const mod of modEvdevs) {
        if (!(await this.notifyKey(handle, mod, 1))) {
          for (let i = pressedMods.length - 1; i >= 0; i--) {
            await this.notifyKey(handle, pressedMods[i], 0);
          }
          return;
        }
        pressedMods.push(mod);
      }
      const pressedMain = await this.notifyKey(handle, evdev, 1);
      if (pressedMain) {
        await this.notifyKey(handle, evdev, 0);
        const holdMs = Math.max(releaseDelayMs, MOD_RELEASE_MS);
        if (holdMs > 0 && pressedMods.length > 0) await wait(holdMs);
      }
      for (let i = pressedMods.length - 1; i >= 0; i--) {
        await this.notifyKey(handle, pressedMods[i], 0);
      }
      if (pressedMain) this.lastTapAt = Date.now();
    });
  }

  keyToggle(keycode: number, direction: "down" | "up"): void {
    const evdev = uiohookToEvdev(keycode);
    if (evdev === undefined) return;
    const state = direction === "down" ? 1 : 0;
    this.enqueue(async (handle) => {
      await this.notifyKey(handle, evdev, state);
    }, direction === "up");
  }

  /** Waits until all queued key events have finished sending. */
  async flush(): Promise<void> {
    await this.queue;
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.active = false;
    await this.closeCurrentSession();
  }

  private async closeCurrentSession(): Promise<void> {
    const handle = this.sessionHandle;
    this.sessionHandle = null;
    if (!handle) {
      this.pressedKeys.clear();
      return;
    }
    await this.queue;
    for (const key of [...this.pressedKeys].reverse()) {
      try {
        await this.notifyKey(handle, key, 0);
      } catch (error) {
        this.logger.write(
          `warn [Wayland] Cannot release key ${key}: ${(error as Error).message}`,
        );
      }
    }
    this.pressedKeys.clear();
    await closePortalSession(this.dbus, handle);
  }

  private enqueue(
    op: (handle: string) => Promise<void>,
    isRelease = false,
  ): void {
    const queuedAt = Date.now();
    this.queue = this.queue
      .then(async () => {
        if (this.disposed) return;
        const handle =
          this.sessionHandle ?? (this.opening ? await this.opening : null);
        if (this.disposed) return;
        if (!handle) {
          if (!isRelease && !this.memoryToken) {
            this.onStateChange?.({ permissionNeeded: true, remind: true });
          }
          return;
        }
        if (!isRelease && Date.now() - queuedAt > this.maxKeyAgeMs) return;
        try {
          await op(handle);
        } catch (error) {
          this.sessionHandle = null;
          this.memoryToken = null;
          this.pressedKeys.clear();
          this.onStateChange?.({ permissionNeeded: true });
          throw error;
        }
      })
      .catch((error: unknown) => {
        this.logger.write(
          `error [Wayland] Cannot send key: ${(error as Error).message}`,
        );
      });
  }

  private async notifyKey(
    handle: string,
    evdevKeycode: number,
    state: number,
  ): Promise<boolean> {
    if (state === 1) {
      if (!(await this.isGameFocused())) return false;
      if (this.disposed || this.sessionHandle !== handle) return false;
    } else if (!this.pressedKeys.has(evdevKeycode)) {
      return false;
    }
    await notifyRemoteDesktopKey(this.dbus, handle, evdevKeycode, state);
    if (state === 1) this.pressedKeys.add(evdevKeycode);
    else this.pressedKeys.delete(evdevKeycode);
    return true;
  }

  private async openOnce(
    restoreToken: string | undefined,
    interactive: boolean,
  ): Promise<string | null> {
    if (!this.opening) {
      this.opening = this.openSession(restoreToken, interactive)
        .catch((error: unknown) => {
          this.logger.write(
            `warn [Wayland] RemoteDesktop session failed: ${(error as Error).message}`,
          );
          this.onStateChange?.({ permissionNeeded: true });
          return null;
        })
        .finally(() => {
          this.opening = null;
        });
    }
    return await this.opening;
  }

  private async openSession(
    restoreToken: string | undefined,
    interactive: boolean,
  ): Promise<string | null> {
    if (!this.matchReady) {
      await this.dbus.addMatch(
        `type='signal',interface='${PORTAL_REQUEST_IFACE}',member='Response'`,
      );
      this.matchReady = true;
    }

    const handle = await createRemoteDesktopSession(this.dbus, this.tokenSeq++);

    const started = await startRemoteDesktopKeyboard(
      this.dbus,
      handle,
      this.tokenSeq++,
      restoreToken,
      this.onPrompt,
    );
    if (started.code !== 0) {
      await closePortalSession(this.dbus, handle);
      this.memoryToken = null;
      this.logger.write(
        "warn [Wayland] RemoteDesktop keyboard permission was denied",
      );
      this.onStateChange?.({ permissionNeeded: true });
      return null;
    }

    const nextToken = variantField(started.results, "restore_token");
    if (typeof nextToken === "string" && nextToken !== "") {
      this.memoryToken = nextToken;
      try {
        await this.tokens.save({ remoteDesktop: nextToken });
      } catch (error) {
        this.logger.write(
          `warn [Wayland] Failed to save RemoteDesktop restore token: ${(error as Error).message}`,
        );
      }
    }

    if (this.disposed || (!interactive && !this.active)) {
      await closePortalSession(this.dbus, handle);
      return null;
    }

    this.sessionHandle = handle;
    this.onStateChange?.({ permissionNeeded: false });
    waylandDebug(
      this.logger,
      `RemoteDesktop session ready (restore_token=${String(Boolean(restoreToken))})`,
    );
    return handle;
  }
}
