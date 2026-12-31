import type { App } from "electron";
import type { uIOhook } from "uiohook-napi";

/** Runs `start` once Electron is ready, on macOS only after `hasPermission` resolves true; quits otherwise. */
export async function startWhenReady(
  app: Pick<App, "whenReady" | "quit">,
  platform: NodeJS.Platform,
  hasPermission: () => Promise<boolean>,
  start: () => Promise<void>,
): Promise<void> {
  if (platform === "darwin") {
    if (!(await hasPermission())) {
      console.warn("Accessibility permission not granted, exiting");
      app.quit();
      return;
    }
  }
  // Electron emits `ready` once, which can happen during the permission wait,
  // and only whenReady() also resolves after that.
  await app.whenReady();
  await start();
}

/** The part of Electron's `App` that `runInputHook()` uses. */
export interface QuittingApp {
  once: (event: "will-quit", listener: () => void) => unknown;
}

/**
 * Starts the hook of the keys and the mouse until Electron quits. An event of a hook that still runs then has no code left
 * to call, which ends the process with a crash report.
 */
export function runInputHook(
  app: QuittingApp,
  hook: Pick<typeof uIOhook, "start" | "stop">,
): void {
  hook.start();
  app.once("will-quit", () => {
    hook.stop();
  });
}
