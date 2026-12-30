import type { Logger } from "../RemoteLogger";

/** The most stops that a minute of the log names. */
export const STOPS_A_MINUTE = 3;

const MINUTE_MS = 60_000;

/** Logs the stops of web views. A page can repeat a try without end, so this only counts those over the limit. */
export class StopLog {
  private writtenAt: number[] = [];
  private leftOut = 0;

  constructor(
    private readonly logger: Pick<Logger, "write">,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Writes the line with the number of lines left out since the last one, or leaves it out. */
  write(message: string): void {
    const now = this.now();
    this.writtenAt = this.writtenAt.filter((time) => now - time < MINUTE_MS);
    if (this.writtenAt.length >= STOPS_A_MINUTE) {
      this.leftOut++;
      return;
    }
    this.writtenAt.push(now);
    const note = this.leftOut
      ? ` (stops left out before it: ${this.leftOut})`
      : "";
    this.leftOut = 0;
    this.logger.write(message + note);
  }
}
