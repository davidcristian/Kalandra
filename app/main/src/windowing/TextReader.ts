import type { TextReading } from "../../../ipc/text-reading";
import type { Logger } from "../RemoteLogger";
import type { ServerEvents } from "../server";
import {
  ReadingTimeout,
  startTextProcess,
  type TextProcess,
} from "./text-process-client";

const TIMEOUT_MS = 15_000;
const OFF = "no setting that reads text is on";

/**
 * Reads the text of the images the overlay page sends, on Windows while a setting that reads text is on, and keeps none.
 * The process that reads them stays until the setting is off, since its start takes about 100 ms and a reading about 10.
 */
export class TextReader {
  private enabled = false;
  private busy = false;
  private language = "en";
  private process: TextProcess | null = null;

  constructor(
    private readonly server: ServerEvents,
    private readonly logger: Pick<Logger, "write">,
    private readonly start: typeof startTextProcess = startTextProcess,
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

  /** Turns the reader on or off, for a game in the app's `language`. Without `startsNow`, the first image starts its process. */
  update(enabled: boolean, language: string, startsNow = enabled): void {
    this.enabled = enabled;
    if (!enabled || language !== this.language) this.stopProcess();
    this.language = language;
    if (enabled && startsNow && process.platform === "win32") {
      this.runningProcess();
    }
  }

  private stopProcess() {
    this.process?.stop();
    this.process = null;
  }

  private runningProcess() {
    if (this.process === null || this.process.ended) {
      this.process = this.start(this.language);
    }
    return this.process;
  }

  private async read(image: string): Promise<TextReading> {
    if (process.platform !== "win32") {
      return { error: "only Windows reads text" };
    }
    if (!this.enabled) return { error: OFF };
    if (this.busy) return { error: "another image is being read" };
    this.busy = true;
    try {
      const result = await this.runningProcess().ask(image, TIMEOUT_MS);
      if ("error" in result) {
        this.logger.write(
          `error [TextReader] Cannot read text: ${result.error}`,
        );
        // A new one sees a language that the user installs in between
        this.stopProcess();
      }
      return result;
    } catch (error) {
      if (!this.enabled) return { error: OFF };
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.write(
        `error [TextReader] The text recognition failed or timed out: ${reason}`,
      );
      return {
        error:
          error instanceof ReadingTimeout
            ? "the text recognition timed out"
            : "the text recognition stopped",
      };
    } finally {
      this.busy = false;
    }
  }
}
