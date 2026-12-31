import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Logger } from "../RemoteLogger";
import {
  type ClipboardBackend,
  electronClipboardBackend,
} from "../shortcuts/input-backend";

const TIMEOUT_MS = 1500;

export interface WaylandClipboardTools {
  paste: () => Promise<string>;
  copy: (text: string) => Promise<void>;
}

function hasExecutableInPath(binary: string, dirs: string[]): boolean {
  for (const dir of dirs) {
    if (!dir) continue;
    try {
      fs.accessSync(path.join(dir, binary), fs.constants.X_OK);
      return true;
    } catch {
      // Try next PATH entry
    }
  }
  return false;
}

/** Returns whether both `wl-paste` and `wl-copy` exist as executables in `PATH`. */
export function hasWlClipboard(envPath = process.env.PATH ?? ""): boolean {
  const dirs = envPath.split(path.delimiter);
  return (
    hasExecutableInPath("wl-paste", dirs) &&
    hasExecutableInPath("wl-copy", dirs)
  );
}

/** Runs `wl-paste --no-newline --type text` and treats an empty or non-text Wayland clipboard as `""`. */
export async function runWlPaste(
  binary = "wl-paste",
  timeoutMs = TIMEOUT_MS,
): Promise<string> {
  return await new Promise((resolve, reject) => {
    execFile(
      binary,
      ["--no-newline", "--type", "text"],
      { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) {
          resolve(stdout);
          return;
        }
        if (
          stderr.includes("Nothing is copied") ||
          stderr.includes("No selection") ||
          stderr.includes("Clipboard content is not available") ||
          stderr.includes("No suitable type of content copied")
        ) {
          resolve("");
          return;
        }
        reject(error);
      },
    );
  });
}

/** Runs `wl-copy` with stdout/stderr ignored so the background selection server does not block completion. */
export async function runWlCopy(
  text: string,
  binary = "wl-copy",
  timeoutMs = TIMEOUT_MS,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(binary, ["--type", "text/plain;charset=utf-8"], {
      stdio: ["pipe", "ignore", "ignore"],
    });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      reject(new Error("wl-copy timed out"));
    }, timeoutMs);

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`wl-copy exited with code ${String(code)}`));
    });
    child.stdin.on("error", () => {
      // Ignore EPIPE when wl-copy exits before consuming stdin; close handler reports the exit code
    });
    child.stdin.end(text, "utf8");
  });
}

function isMissingBinary(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

/**
 * Wayland clipboard adapter using `wl-paste` and `wl-copy` (`ext-data-control` / `wlr-data-control`), so Kalandra can
 * read and write the clipboard while the overlay does not have keyboard focus. Falls back to Electron's clipboard if
 * `wl-clipboard` is not installed.
 */
export class WaylandClipboard implements ClipboardBackend {
  private fallbackOnly = false;

  constructor(
    private readonly logger: Pick<Logger, "write">,
    private readonly tools: WaylandClipboardTools = {
      paste: async () => await runWlPaste(),
      copy: async (text) => {
        await runWlCopy(text);
      },
    },
    private readonly fallback: ClipboardBackend = electronClipboardBackend,
  ) {}

  async readText(): Promise<string> {
    if (this.fallbackOnly) return await this.fallback.readText();
    try {
      return await this.tools.paste();
    } catch (error) {
      if (isMissingBinary(error)) {
        this.switchToFallback("wl-paste");
        return await this.fallback.readText();
      }
      throw error;
    }
  }

  async writeText(text: string): Promise<void> {
    if (this.fallbackOnly) {
      await this.fallback.writeText(text);
      return;
    }
    try {
      await this.tools.copy(text);
    } catch (error) {
      if (isMissingBinary(error)) {
        this.switchToFallback("wl-copy");
        await this.fallback.writeText(text);
        return;
      }
      throw error;
    }
  }

  private switchToFallback(tool: string) {
    this.fallbackOnly = true;
    this.logger.write(
      `error [Wayland] ${tool} is not installed; install wl-clipboard so Kalandra can copy items while the game has focus`,
    );
  }
}
