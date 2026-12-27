import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type CaptureEnvironment,
  captureFrame,
  FIRST_FRAME_MS,
  POLL_MS,
  readGameWindow,
} from "@/web/screen-reading/game-frame";

class FakeTrack {
  stopped = false;
  stop() {
    this.stopped = true;
  }
}

class FakeStream {
  readonly tracks = [new FakeTrack(), new FakeTrack()];
  getTracks = () => this.tracks;
}

interface FakeVideo {
  videoWidth: number;
  videoHeight: number;
}

/** Stands in for the page's capture, and keeps whether the capture still ran when the frame was copied. */
class FakeCapture implements CaptureEnvironment<FakeVideo, FakeStream> {
  readonly stream = new FakeStream();
  readonly video: FakeVideo = { videoWidth: 2560, videoHeight: 1440 };
  readonly copies: Array<{ width: number; height: number }> = [];
  requests: DisplayMediaStreamOptions[] = [];
  playFailure: Error | null = null;

  getDisplayMedia = async (options: DisplayMediaStreamOptions) => {
    this.requests.push(options);
    return this.stream;
  };

  play = async () => {
    if (this.playFailure) throw this.playFailure;
    return this.video;
  };

  copyFrame = (_video: FakeVideo, size: { width: number; height: number }) => {
    this.copies.push(size);
    return () => ({ width: 1, height: 1, data: new Uint8ClampedArray(4) });
  };

  get ended() {
    return this.stream.tracks.every(({ stopped }) => stopped);
  }
}

let capture: FakeCapture;

beforeEach(() => {
  vi.useFakeTimers();
  capture = new FakeCapture();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("captureFrame", () => {
  it("copies one frame without sound, and ends the capture before it returns", async () => {
    const frame = await captureFrame(capture);

    expect(frame.size).toEqual({ width: 2560, height: 1440 });
    expect(capture.requests).toEqual([{ video: true, audio: false }]);
    expect(capture.copies).toHaveLength(1);
    expect(capture.ended).toBe(true);
  });

  it("waits for the first frame", async () => {
    capture.video.videoWidth = 0;
    const done = captureFrame(capture);
    await vi.advanceTimersByTimeAsync(5 * POLL_MS);
    expect(capture.copies).toEqual([]);

    capture.video.videoWidth = 1920;
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect((await done).size.width).toBe(1920);
  });

  it("ends the capture and fails when no frame comes", async () => {
    capture.video.videoHeight = 0;
    const failure = expect(captureFrame(capture)).rejects.toThrow(
      "Windows gave no picture of the game window",
    );
    await vi.advanceTimersByTimeAsync(FIRST_FRAME_MS + POLL_MS);

    await failure;
    expect(capture.ended).toBe(true);
  });

  it("ends the capture and fails when the video never starts", async () => {
    capture.play = async () => await new Promise<never>(() => {});
    const failure = expect(captureFrame(capture)).rejects.toThrow(
      "Windows gave no picture of the game window",
    );
    await vi.advanceTimersByTimeAsync(FIRST_FRAME_MS);

    await failure;
    expect(capture.ended).toBe(true);
  });

  it("fails when Windows starts no capture, and ends one that starts later", async () => {
    let start: (stream: FakeStream) => void = () => {};
    capture.getDisplayMedia = async () =>
      await new Promise<FakeStream>((resolve) => {
        start = resolve;
      });
    const failure = expect(captureFrame(capture)).rejects.toThrow(
      "Windows gave no picture of the game window",
    );
    await vi.advanceTimersByTimeAsync(FIRST_FRAME_MS);
    await failure;
    expect(capture.ended).toBe(false);

    start(capture.stream);
    await vi.advanceTimersByTimeAsync(0);
    expect(capture.ended).toBe(true);
  });

  it("leaves no timer after a picture", async () => {
    await captureFrame(capture);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ends the capture when the video cannot play", async () => {
    capture.playFailure = new Error("no decoder");

    await expect(captureFrame(capture)).rejects.toThrow("no decoder");
    expect(capture.ended).toBe(true);
  });
});

describe("readGameWindow", () => {
  /** Each `drawImage()` call, with what it drew. */
  const drawn: Array<[source: string, ...area: number[]]> = [];

  function stubPage(hasContext = true) {
    drawn.length = 0;
    vi.stubGlobal("navigator", {
      mediaDevices: { getDisplayMedia: async () => capture.stream },
    });
    vi.stubGlobal("document", {
      createElement: () => ({
        name: "video",
        videoWidth: 200,
        videoHeight: 100,
        play: async () => {},
      }),
    });
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        name = "canvas";
        getContext() {
          if (!hasContext) return null;
          return {
            drawImage: ({ name }: { name: string }, ...area: number[]) => {
              drawn.push([name, ...area]);
            },
            getImageData: (_x: number, _y: number, w: number, h: number) => ({
              width: w,
              height: h,
              data: new Uint8ClampedArray(w * h * 4),
            }),
          };
        }
      },
    );
  }

  it("reads every part from the one copy of the video", async () => {
    stubPage();
    const frame = await readGameWindow();
    expect(capture.ended).toBe(true);

    const image = frame.read({ width: 100, height: 60, scale: 0.5 });
    frame.read({ width: 10, height: 10, scale: 1 });

    expect([image.width, image.height]).toEqual([50, 30]);
    expect(drawn).toEqual([
      ["video", 0, 0],
      ["canvas", 0, 0, 100, 60, 0, 0, 50, 30],
      ["canvas", 0, 0, 10, 10, 0, 0, 10, 10],
    ]);
  });

  it("fails without a 2D canvas", async () => {
    stubPage(false);

    await expect(readGameWindow()).rejects.toThrow("the page has no 2D canvas");
    expect(capture.ended).toBe(true);
  });
});
