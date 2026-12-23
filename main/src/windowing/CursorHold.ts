import type { Logger } from "../RemoteLogger";
import { CURSOR_SCRIPT } from "./cursor-script";
import { startLineProgram } from "./line-program";
import { powerShellPath } from "./TextReader";

/** The longest wait for an answer. The first one waits for the start of PowerShell, about 700 ms. */
const TIMEOUT_MS = 3000;
/** How long PowerShell stays after the last use. */
export const IDLE_MS = 5 * 60_000;

/** Keeps the mouse at its place for a moment, on Windows. */
export class CursorHold {
  private shell: ReturnType<typeof startLineProgram> | null = null;
  private idle?: ReturnType<typeof setTimeout>;
  private hasFailed = false;

  constructor(
    private readonly logger: Pick<Logger, "write">,
    private readonly start: typeof startLineProgram = startLineProgram,
  ) {}

  /** Starts PowerShell, so that the first hold does not wait for it. */
  readonly prepare = (): void => {
    if (process.platform !== "win32" || this.hasFailed) return;
    clearTimeout(this.idle);
    this.idle = setTimeout(() => {
      this.shell?.stop();
      this.shell = null;
    }, IDLE_MS);
    if (this.shell && !this.shell.ended) return;
    this.shell = this.start(powerShellPath(process.env.SystemRoot), [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      CURSOR_SCRIPT,
    ]);
  };

  /** Resolves once the mouse cannot move, or cannot be kept from it. The script lets it go after 2 seconds at the latest. */
  readonly hold = async (): Promise<void> => {
    this.prepare();
    await this.tell("hold");
  };

  readonly free = async (): Promise<void> => {
    await this.tell("free");
  };

  private async tell(line: "hold" | "free"): Promise<void> {
    if (!this.shell || this.shell.ended) return;
    try {
      await this.shell.ask(line, TIMEOUT_MS);
    } catch {
      this.shell = null;
      // Where PowerShell cannot run the script, each copy would wait for it again
      this.hasFailed = true;
      this.logger.write(
        "warn [CursorHold] Cannot keep the mouse at its place: PowerShell failed or timed out",
      );
    }
  }
}
