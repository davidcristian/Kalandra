import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IpcReadText, IpcTextRead } from "@ipc/text-reading";
import type { IpcEvent } from "@ipc/types";
import { Host } from "@/web/background/IPC";
import {
  ANSWER_MS,
  pngBase64,
  readText,
} from "@/web/expedition-prices/read-text";

const IMAGE = { width: 1, height: 1, data: new Uint8ClampedArray(4) };
const LINES = [
  { text: "1x Chaos Orb", left: 2, right: 90, top: 1, bottom: 9, words: [] },
];

let sent: IpcEvent[];
let listeners: Set<(payload: IpcTextRead["payload"]) => void>;

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  listeners = new Set();
  vi.mocked(Host.sendEvent).mockImplementation((event) => {
    sent.push(event);
  });
  vi.mocked(Host.onEvent).mockImplementation((_name, cb) => {
    const listener = cb as (payload: unknown) => void;
    const controller = new AbortController();
    listeners.add(listener);
    controller.signal.addEventListener("abort", () => {
      listeners.delete(listener);
    });
    return controller;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function ask() {
  const reading = readText(IMAGE, async () => "cG5n");
  await vi.advanceTimersByTimeAsync(0);
  const { payload } = sent.at(-1) as IpcReadText;
  return { reading, payload };
}

describe("readText", () => {
  it("sends the image to main, and returns the answer with its id alone", async () => {
    const { reading, payload } = await ask();
    expect(payload).toEqual({ id: expect.any(Number), image: "cG5n" });

    for (const listener of listeners) {
      listener({ id: payload.id + 1, result: { error: "of another image" } });
      listener({ id: payload.id, result: { lines: LINES } });
    }

    await expect(reading).resolves.toEqual({ lines: LINES });
    expect(listeners.size).toBe(0);
  });

  it("stops waiting when main sends no answer", async () => {
    const { reading } = await ask();
    await vi.advanceTimersByTimeAsync(ANSWER_MS);

    await expect(reading).resolves.toEqual({ error: "main did not answer" });
    expect(listeners.size).toBe(0);
  });
});

describe("pngBase64", () => {
  function stubCanvas(context: unknown, png: Uint8Array<ArrayBuffer>) {
    vi.stubGlobal(
      "ImageData",
      class {
        readonly colorSpace = "srgb";
      },
    );
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext = () => context;
        convertToBlob = async () => new Blob([png]);
      },
    );
  }

  it("writes every byte of a PNG larger than one part", async () => {
    const png = Uint8Array.from({ length: 20_000 }, (_, i) => i % 256);
    stubCanvas({ putImageData: () => {} }, png);

    const base64 = await pngBase64(IMAGE);

    expect(Buffer.from(base64, "base64")).toEqual(Buffer.from(png));
  });

  it("fails without a canvas", async () => {
    stubCanvas(null, new Uint8Array());
    await expect(pngBase64(IMAGE)).rejects.toThrow("the page has no 2D canvas");
  });
});
