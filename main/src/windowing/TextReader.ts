import { execFile } from "node:child_process";
import path from "node:path";
import type { TextLine, TextReading } from "../../../ipc/text-reading";
import type { Logger } from "../RemoteLogger";
import type { ServerEvents } from "../server";
import { TEXT_SCRIPT } from "./text-script";

const TIMEOUT_MS = 15_000;

/** Runs a program with `input` as its input, and returns what it writes; a failure or a timeout rejects. */
export async function runProgram(
  program: string,
  args: readonly string[],
  input: string,
  timeout = TIMEOUT_MS,
): Promise<string> {
  return await new Promise((resolve, reject) => {
    const child = execFile(
      program,
      args,
      { timeout, windowsHide: true },
      (error, stdout) => {
        if (error) reject(error);
        else resolve(stdout);
      },
    );
    // A process that ends before it reads its input closes the pipe, and the callback above reports why it ended
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input);
  });
}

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

/** Reads the text of the images the overlay page sends, on Windows while the Expedition prices are on, and keeps none. */
export class TextReader {
  private enabled = false;
  private busy = false;

  constructor(
    private readonly server: ServerEvents,
    private readonly logger: Pick<Logger, "write">,
    private readonly run: typeof runProgram = runProgram,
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

  update(enabled: boolean): void {
    this.enabled = enabled;
  }

  private async read(image: string): Promise<TextReading> {
    if (process.platform !== "win32") {
      return { error: "only Windows reads text" };
    }
    if (!this.enabled) return { error: "the Expedition prices are off" };
    if (this.busy) return { error: "another image is being read" };
    this.busy = true;
    try {
      const output = await this.run(
        powerShellPath(process.env.SystemRoot),
        ["-NoProfile", "-NonInteractive", "-Command", TEXT_SCRIPT],
        image,
      );
      const result = parseReading(output);
      if ("error" in result) {
        this.logger.write(
          `error [TextReader] Cannot read text: ${result.error}`,
        );
      }
      return result;
    } catch (error) {
      // The error's message has the whole script in it, so the log gets none of it
      this.logger.write("error [TextReader] PowerShell failed or timed out");
      return {
        error:
          error instanceof Error && "killed" in error && error.killed === true
            ? "the text recognition timed out"
            : "PowerShell failed",
      };
    } finally {
      this.busy = false;
    }
  }
}
