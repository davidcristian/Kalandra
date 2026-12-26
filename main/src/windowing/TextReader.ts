import path from "node:path";
import type { TextLine, TextReading } from "../../../ipc/text-reading";
import type { Logger } from "../RemoteLogger";
import type { ServerEvents } from "../server";
import { ProgramTimeout, startLineProgram } from "./line-program";
import { textScript } from "./text-script";

const TIMEOUT_MS = 15_000;
const OFF = "the Expedition prices are off";

/** Returns the full path of the PowerShell that every Windows has, so no program of that name elsewhere runs. */
export function powerShellPath(systemRoot = "C:\\Windows"): string {
  return path.win32.join(
    systemRoot,
    "System32\\WindowsPowerShell\\v1.0\\powershell.exe",
  );
}

function isLine(value: unknown): value is TextLine {
  if (typeof value !== "object" || value === null) return false;
  const line = value as Partial<Record<keyof TextLine, unknown>>;
  return (
    typeof line.text === "string" &&
    typeof line.top === "number" &&
    typeof line.bottom === "number"
  );
}

/** Returns the reading that the script wrote, or an error for any other text. */
export function parseReading(output: string): TextReading {
  let value: unknown;
  try {
    value = JSON.parse(output);
  } catch {
    return { error: "the text recognition wrote no result" };
  }
  if (typeof value === "object" && value !== null) {
    if ("error" in value && typeof value.error === "string") {
      return { error: value.error };
    }
    if ("lines" in value && Array.isArray(value.lines)) {
      return { lines: value.lines.filter(isLine) };
    }
  }
  return { error: "the text recognition wrote an unknown result" };
}

/**
 * Reads the text of the images the overlay page sends, on Windows while the Expedition prices are on, and keeps none.
 * PowerShell runs as long as the setting is on, since its start takes about 500 ms and a reading about 10.
 */
export class TextReader {
  private enabled = false;
  private busy = false;
  private language = "en";
  private shell: ReturnType<typeof startLineProgram> | null = null;

  constructor(
    private readonly server: ServerEvents,
    private readonly logger: Pick<Logger, "write">,
    private readonly start: typeof startLineProgram = startLineProgram,
  ) {
    server.onEventAnyClient("OVERLAY->MAIN::read-text", ({ id, image }) => {
      void this.read(image).then((result) => {
        this.server.sendEventTo("broadcast", {
          name: "MAIN->OVERLAY::text-read",
          payload: { id, result },
        });
      }); // read() turns every failure into a result
    });
  }

  /** Turns the reader on or off, for a game in the app's `language`. */
  update(enabled: boolean, language: string): void {
    this.enabled = enabled;
    if (!enabled || language !== this.language) this.stopShell();
    this.language = language;
    if (!enabled) return;
    if (process.platform === "win32") this.runningShell();
  }

  private stopShell() {
    this.shell?.stop();
    this.shell = null;
  }

  private runningShell() {
    if (this.shell === null || this.shell.ended) {
      this.shell = this.start(powerShellPath(process.env.SystemRoot), [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        textScript(this.language),
      ]);
    }
    return this.shell;
  }

  private async read(image: string): Promise<TextReading> {
    if (process.platform !== "win32") {
      return { error: "only Windows reads text" };
    }
    if (!this.enabled) return { error: OFF };
    if (this.busy) return { error: "another image is being read" };
    this.busy = true;
    try {
      const result = parseReading(
        await this.runningShell().ask(image, TIMEOUT_MS),
      );
      if ("error" in result) {
        this.logger.write(
          `error [TextReader] Cannot read text: ${result.error}`,
        );
        // A new one sees a language that the user installs in between
        this.stopShell();
      }
      return result;
    } catch (error) {
      if (!this.enabled) return { error: OFF };
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.write(
        `error [TextReader] PowerShell failed or timed out: ${reason}`,
      );
      return {
        error:
          error instanceof ProgramTimeout
            ? "the text recognition timed out"
            : "Windows did not run PowerShell, which Kalandra needs to read the rewards",
      };
    } finally {
      this.busy = false;
    }
  }
}
