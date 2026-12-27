import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PadState } from "../../ipc/hotkeys";
import {
  POLL_MS,
  SEARCH_MS,
  XboxControllers,
} from "../src/shortcuts/XboxControllers";
import { FakeServer } from "./fake-server";

const PLATFORM = process.platform;

/** Four places for controllers, as Windows has, which count their readings. */
class FakePads {
  places: Array<PadState | null> = [null, null, null, null];
  reads = [0, 0, 0, 0];
  opened = 0;
  failure: Error | null = null;

  readonly open = async () => {
    this.opened += 1;
    if (this.failure) throw this.failure;
    return (place: number) => {
      this.reads[place] += 1;
      return this.places[place];
    };
  };

  hold(place: number, ...buttons: number[]) {
    this.places[place] = { buttons, isStickMoved: false };
  }
}

let server: FakeServer;
let pads: FakePads;
let lines: string[];
let controllers: XboxControllers;

function onPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform });
}

/** Returns the buttons of each controller in each message since the last call. */
function sent() {
  return server.sent
    .splice(0)
    .flatMap((event) =>
      event.name === "MAIN->OVERLAY::controller-state"
        ? [event.payload.pads.map(({ buttons }) => buttons)]
        : [],
    );
}

const readings = async (count: number) => {
  await vi.advanceTimersByTimeAsync(count * POLL_MS);
};

beforeEach(() => {
  vi.useFakeTimers();
  onPlatform("win32");
  server = new FakeServer();
  pads = new FakePads();
  lines = [];
  controllers = new XboxControllers(
    server,
    { write: (line) => lines.push(line) },
    pads.open,
  );
});

afterEach(() => {
  controllers.update(false);
  onPlatform(PLATFORM);
  vi.useRealTimers();
});

describe("XboxControllers", () => {
  it("sends the buttons of the connected controllers once for each change", async () => {
    pads.hold(0);
    pads.hold(2, 3);
    controllers.update(true);
    await readings(5);
    expect(sent()).toEqual([[[], [3]]]);

    pads.hold(0, 10, 11);
    await readings(5);
    expect(sent()).toEqual([[[10, 11], [3]]]);
  });

  it("reads an empty place only now and then, and finds a controller connected later", async () => {
    pads.hold(0);
    controllers.update(true);
    await readings(50);
    expect(pads.reads[0]).toBe(50);
    expect(pads.reads[1]).toBe(1);
    sent();

    pads.hold(1, 4);
    await vi.advanceTimersByTimeAsync(SEARCH_MS);
    expect(sent()).toEqual([[[], [4]]]);
  });

  it("sends that a disconnected controller has no button down", async () => {
    pads.hold(0, 10);
    controllers.update(true);
    await readings(2);
    pads.places[0] = null;
    await readings(2);
    expect(sent()).toEqual([[[10]], []]);
  });

  it("stops while it is off, releases what was held, and starts again without loading XInput twice", async () => {
    pads.hold(0, 10);
    controllers.update(true);
    controllers.update(true);
    await readings(2);
    controllers.update(false);
    expect(sent()).toEqual([[[10]], []]);
    const [reads] = pads.reads;
    await readings(20);
    expect(pads.reads[0]).toBe(reads);

    controllers.update(true);
    await readings(2);
    expect(sent()).toEqual([[[10]]]);
    expect(pads.opened).toBe(1);
  });

  it("reads nothing when it is turned off while XInput loads", async () => {
    controllers.update(true);
    controllers.update(false);
    await readings(20);
    expect(pads.reads).toEqual([0, 0, 0, 0]);
  });

  it("logs that XInput does not load", async () => {
    pads.failure = new Error("not found");
    controllers.update(true);
    await readings(2);
    expect(lines).toEqual([
      expect.stringContaining(
        "error [XboxControllers] Cannot read Xbox controllers: Error: not found",
      ),
    ]);
    expect(sent()).toEqual([]);
  });

  it.each(["linux", "darwin"] as const)(
    "reads nothing on %s, where the page reads every controller",
    async (platform) => {
      onPlatform(platform);
      controllers.update(true);
      await readings(5);
      expect(pads.opened).toBe(0);
    },
  );
});
