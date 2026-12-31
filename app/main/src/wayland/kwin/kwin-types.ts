import type { BrowserWindow, Point, Rectangle } from "electron";
import fs from "node:fs/promises";
import { KWIN_OVERLAY_TITLE } from "./kwin-script";

export const EMPTY_BOUNDS: Rectangle = { x: 0, y: 0, width: 0, height: 0 };

/** Window constructor options for the Wayland click-through overlay on KWin 6. */
export const KWIN_OVERLAY_WINDOW_OPTS: Electron.BrowserWindowConstructorOptions =
  {
    title: KWIN_OVERLAY_TITLE,
    transparent: true,
    frame: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    resizable: true,
    show: false,
  };

/** Minimal `BrowserWindow` surface that `KwinOverlayHost` manipulates. */
export type KwinWindow = Pick<
  BrowserWindow,
  | "setTitle"
  | "setIgnoreMouseEvents"
  | "setFocusable"
  | "isVisible"
  | "showInactive"
  | "show"
  | "hide"
  | "setBounds"
> & {
  hideFully?: () => void;
  on?: (
    event: "page-title-updated",
    listener: (e: { preventDefault: () => void }) => void,
  ) => unknown;
};

/** Window and pointer events sent from the KWin script to `KwinOverlayHost` via D-Bus. */
export interface KwinReport {
  type:
    | "attach"
    | "detach"
    | "active"
    | "bounds"
    | "cursor"
    | "overlay"
    | "debug";
  bounds?: Rectangle | null;
  cursor?: Point | null;
  game?: boolean;
  overlay?: boolean;
  fullScreen?: boolean;
  message?: string;
  x?: number;
  y?: number;
}

/** Parses a JSON `Report` payload from the KWin script, returning null on invalid input. */
export function parseKwinReport(raw: string): KwinReport | null {
  try {
    return JSON.parse(raw) as KwinReport;
  } catch {
    return null;
  }
}

/** Commands returned by `KwinOverlayHost.NextCommand` to the KWin script. */
export interface KwinCommand {
  op:
    | "place"
    | "focus-overlay"
    | "focus-game"
    | "portal-prompt"
    | "noop"
    | "stop";
  bounds?: Rectangle;
  active?: boolean;
}

/** Long-poll command queue with a heartbeat so KWin's D-Bus `NextCommand` call never times out. */
export class KwinCommandChannel {
  private readonly queue: KwinCommand[] = [];
  private waiter: ((cmd: KwinCommand) => void) | null = null;
  private closed = false;

  constructor(private readonly heartbeatMs: number) {}

  send(cmd: KwinCommand): void {
    if (this.waiter) {
      const resolve = this.waiter;
      this.waiter = null;
      resolve(cmd);
    } else {
      this.queue.push(cmd);
    }
  }

  close(): void {
    this.closed = true;
    this.queue.length = 0;
    this.send({ op: "stop" });
  }

  async next(): Promise<KwinCommand> {
    const queued = this.queue.shift();
    if (queued) return queued;
    if (this.closed) return { op: "stop" };
    return await new Promise<KwinCommand>((resolve) => {
      const finish = (cmd: KwinCommand) => {
        clearTimeout(timer);
        resolve(cmd);
      };
      const timer = setTimeout(() => {
        if (this.waiter !== finish) return;
        this.waiter = null;
        resolve({ op: "noop" });
      }, this.heartbeatMs);
      timer.unref();
      this.waiter = finish;
    });
  }
}

/** Tracks an in-flight `focusTarget()` request until KWin confirms game focus, focus leaves, or a timeout expires. */
export class TargetFocusWaiter {
  private pending: Promise<boolean> | null = null;
  private finish: ((focused: boolean) => void) | null = null;

  constructor(private readonly timeoutMs = 500) {}

  request(): void {
    this.settle(false);
    this.pending = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        this.settle(false);
      }, this.timeoutMs);
      timer.unref();
      this.finish = (focused) => {
        clearTimeout(timer);
        this.pending = null;
        this.finish = null;
        resolve(focused);
      };
    });
  }

  settle(focused: boolean): void {
    this.finish?.(focused);
  }

  async wait(): Promise<boolean> {
    return this.pending ? await this.pending : false;
  }
}

/** Removes a temporary KWin script directory, ignoring errors. */
export async function removeKwinScriptDir(dir: string | null): Promise<void> {
  if (!dir) return;
  try {
    await fs.rm(dir, { recursive: true, force: true });
  } catch {
    // Temp directory cleanup is best-effort
  }
}

/** Tracks a temporary KWin script directory until KWin starts calling back or `cleanup()` runs. */
export class KwinScriptDir {
  private dir: string | null = null;
  private connected = false;

  set(dir: string): void {
    if (this.connected) void removeKwinScriptDir(dir);
    else this.dir = dir;
  }

  markRunning(): void {
    this.connected = true;
    void this.cleanup();
  }

  async cleanup(): Promise<void> {
    const dir = this.dir;
    this.dir = null;
    await removeKwinScriptDir(dir);
  }
}
