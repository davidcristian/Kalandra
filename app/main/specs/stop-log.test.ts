import { afterEach, describe, expect, it, vi } from "vitest";
import { STOPS_A_MINUTE, StopLog } from "../src/windowing/stop-log";

/** A log with a clock that the test sets, in seconds. */
function limited() {
  const lines: string[] = [];
  const clock = { seconds: 0 };
  const log = new StopLog(
    { write: (line) => lines.push(line) },
    () => clock.seconds * 1000,
  );
  return { log, lines, clock };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("StopLog", () => {
  it("writes each of a few lines as it is", () => {
    const { log, lines } = limited();

    log.write("a");
    log.write("b");

    expect(lines).toEqual(["a", "b"]);
  });

  it("leaves out the lines over the limit, and counts them in the next one", () => {
    const { log, lines, clock } = limited();

    for (let i = 0; i < 1000; i++) log.write("a");
    clock.seconds = 59;
    log.write("a");
    expect(lines).toEqual(Array(STOPS_A_MINUTE).fill("a"));

    clock.seconds = 60;
    log.write("b");
    log.write("c");
    expect(lines.slice(STOPS_A_MINUTE)).toEqual([
      `b (stops left out before it: ${1001 - STOPS_A_MINUTE})`,
      "c",
    ]);
  });

  it("writes no more than the limit in any minute of a page that never ends", () => {
    const { log, lines, clock } = limited();

    for (; clock.seconds < 600; clock.seconds++) log.write("a");

    expect(lines).toHaveLength(10 * STOPS_A_MINUTE);
  });

  it("reads the time of the computer without a clock", () => {
    vi.useFakeTimers();
    const lines: string[] = [];
    const log = new StopLog({ write: (line) => lines.push(line) });

    for (let i = 0; i < STOPS_A_MINUTE + 2; i++) log.write("a");
    vi.advanceTimersByTime(60_000);
    log.write("b");

    expect(lines.slice(STOPS_A_MINUTE)).toEqual([
      "b (stops left out before it: 2)",
    ]);
  });
});
