import { Host } from "@/web/background/IPC";
import { logToMain } from "@/web/background/log-to-main";

/** The text about a reading of the game window that failed. */
export interface ReadingFailure {
  text: "screen_reading.failed" | "screen_reading.administrator";
  error?: string;
}

/** Writes to main's log why a reading of the game window failed, and returns the text about it. */
export function readingFailure(error: unknown): ReadingFailure {
  const message = error instanceof Error ? error.message : String(error);
  logToMain("warn", `Cannot read the game window: ${message}`);
  // Chromium's error for a window that main found and Windows gives no picture of
  const isRefused = error instanceof Error && error.name === "NotReadableError";
  return isRefused && Host.isAdministrator.value
    ? { text: "screen_reading.administrator" }
    : { text: "screen_reading.failed", error: message };
}
