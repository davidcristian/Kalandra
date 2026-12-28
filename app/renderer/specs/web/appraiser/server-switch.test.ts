import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Host } from "@/web/background/IPC";
import {
  CHECK_MS,
  createServerSwitch,
  RETRY_MS,
  VALID_MS,
} from "@/web/appraiser/server-switch";
import { FakeTradeSite } from "./fake-trade-site";

const file = (body: string, status = 200) => ({ status, body });

describe("the server's switch", () => {
  let site: FakeTradeSite;
  let serverSwitch: ReturnType<typeof createServerSwitch>;

  beforeEach(() => {
    vi.useFakeTimers();
    site = new FakeTradeSite();
    vi.mocked(Host.proxy).mockReset();
    vi.mocked(Host.proxy).mockImplementation(site.proxy);
    serverSwitch = createServerSwitch();
  });

  afterEach(() => {
    serverSwitch.stop();
    vi.useRealTimers();
  });

  it("is off before the server says that it is on", async () => {
    expect(serverSwitch.isAllowed()).toBe(false);
    await serverSwitch.check();
    expect(serverSwitch.isAllowed()).toBe(true);
  });

  it.each([
    ["false", file('{"appraiser":false}')],
    ["text", file('{"appraiser":"true"}')],
    ["no such name", file("{}")],
    ["null", file("null")],
    ["no file", file("", 404)],
  ])("goes off at the next look when the server has %s", async (_, answer) => {
    await serverSwitch.check();
    site.switchFile = answer;

    await vi.advanceTimersByTimeAsync(CHECK_MS - 1);
    expect(serverSwitch.isAllowed()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(serverSwitch.isAllowed()).toBe(false);
  });

  it.each([
    ["does not answer", null],
    ["fails", file("", 502)],
    ["sends no JSON", file("<html>")],
  ])(
    "keeps the last answer for half an hour while the server %s",
    async (_, answer) => {
      await serverSwitch.check();
      site.switchFile = answer;

      await vi.advanceTimersByTimeAsync(VALID_MS - 1);
      expect(serverSwitch.isAllowed()).toBe(true);
      await vi.advanceTimersByTimeAsync(1);
      expect(serverSwitch.isAllowed()).toBe(false);

      site.switchFile = file('{"appraiser":true}');
      await vi.advanceTimersByTimeAsync(RETRY_MS);
      expect(serverSwitch.isAllowed()).toBe(true);
    },
  );

  it("does not count an answer from before the computer slept", async () => {
    await serverSwitch.check();
    // The clock goes on while no timer runs
    vi.setSystemTime(Date.now() + VALID_MS);
    expect(serverSwitch.isAllowed()).toBe(false);
  });

  it("asks no more once it stops, and drops an answer that is on its way", async () => {
    await serverSwitch.check();
    const late = serverSwitch.check();
    serverSwitch.stop();
    await late;
    expect(serverSwitch.isAllowed()).toBe(false);

    const { switchReads } = site;
    await vi.advanceTimersByTimeAsync(2 * CHECK_MS);
    expect(site.switchReads).toBe(switchReads);
  });
});
