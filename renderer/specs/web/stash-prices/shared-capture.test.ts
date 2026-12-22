import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LINGER_MS, shareCapture } from "@/web/stash-prices/shared-capture";
import { SyntheticFrame } from "./synthetic-stash";
import { FakeScreen } from "./fake-capture";

describe("shareCapture", () => {
  let screen: FakeScreen;
  let open: ReturnType<typeof shareCapture>;

  beforeEach(() => {
    vi.useFakeTimers();
    screen = new FakeScreen();
    screen.frame = new SyntheticFrame(64, 36);
    open = shareCapture(screen.openCapture);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives two callers one capture, also while it opens, and closes it 2 seconds after the last one", async () => {
    screen.holdRequests = true;
    const opening = Promise.all([open(), open()]);
    screen.answer();
    screen.holdRequests = false;
    const [first, second] = await opening;
    expect(screen.opened).toBe(1);
    expect(second.size()).toEqual({ width: 64, height: 36 });

    first.close();
    first.close();
    vi.advanceTimersByTime(2 * LINGER_MS);
    expect(screen.closed).toBe(0);
    second.close();
    vi.advanceTimersByTime(LINGER_MS - 1);
    expect(screen.closed).toBe(0);
    vi.advanceTimersByTime(1);
    expect(screen.closed).toBe(1);

    await open();
    expect(screen.opened).toBe(2);
  });

  it("keeps the capture when another feature opens it soon after the last one closed it, as on a zone change", async () => {
    (await open()).close();
    vi.advanceTimersByTime(LINGER_MS - 1);
    await open();
    vi.advanceTimersByTime(2 * LINGER_MS);

    expect(screen).toMatchObject({ opened: 1, closed: 0 });
  });

  it("opens a new capture after one that ended or failed", async () => {
    const first = await open();
    first.close();
    screen.ended = true;
    const second = await open();
    expect(screen.opened).toBe(2);
    second.close();

    screen.ended = false;
    screen.failure = new Error("Permission denied");
    await expect(open()).rejects.toThrow("Permission denied");
    screen.failure = null;
    await open();
    expect(screen.opened).toBe(4);
  });
});
