import { promises as fs } from "node:fs";
import path from "node:path";
import { app } from "electron";
import type { Logger } from "./RemoteLogger";
import type { ServerEvents } from "./server";

/** Writes each price check of a dev run as a line of `apt-data/price-samples.dev.jsonl`. It sends nothing. */
export class PriceSampleFile {
  private readonly file = path.join(
    app.getPath("userData"),
    "apt-data",
    "price-samples.dev.jsonl",
  );

  /** The number of lines in the file, once it was read. */
  private lines: number | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    server: ServerEvents,
    private readonly logger: Logger,
  ) {
    server.onEventAnyClient("CLIENT->MAIN::price-sample", (sample) => {
      const line = JSON.stringify({ at: new Date().toISOString(), ...sample });
      // One after the other, since Node does not order parallel writes
      this.queue = this.queue.then(async () => {
        await this.append(line);
      });
    });
  }

  /** Resolves once every price check that came before the call is written. */
  async idle(): Promise<void> {
    await this.queue;
  }

  private async append(line: string): Promise<void> {
    try {
      this.lines ??= await this.countLines();
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      await fs.appendFile(this.file, `${line}\n`);
      this.lines += 1;
      this.logger.write(
        `info [Price samples] Saved price check ${this.lines} in ${this.file}`,
      );
    } catch (error) {
      this.logger.write(
        `error [Price samples] Cannot write a price check: ${(error as Error).message}`,
      );
    }
  }

  private async countLines(): Promise<number> {
    try {
      return (await fs.readFile(this.file, "utf8")).split("\n").length - 1;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
      throw error;
    }
  }
}
