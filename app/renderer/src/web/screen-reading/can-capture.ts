import { Host } from "@/web/background/IPC";

/** Returns whether the hotkey can read the game window: main grants the picture only in the app on Windows. */
export function canCapture(): boolean {
  return Host.isElectron && navigator.userAgent.includes("Windows");
}
