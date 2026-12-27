import type { PixelImage } from "@/web/stash-prices/cell-classifier";
import type { Size } from "@/web/stash-prices/stash-grid";

/** One picture of the game window, kept in memory while a key press uses it. */
export interface GameFrame {
  size: Size;
  /** Returns the top left `width` by `height` pixels of the picture, drawn at `scale`. */
  read: (area: Size & { scale: number }) => PixelImage;
}

/** The part of `MediaStream` that the capture uses. */
export interface StreamLike {
  getTracks: () => ReadonlyArray<{ stop: () => void }>;
}

/** The part of `HTMLVideoElement` that gives the size of the frames. */
export interface VideoLike {
  readonly videoWidth: number;
  readonly videoHeight: number;
}

/** What the capture needs from the page. */
export interface CaptureEnvironment<
  Video extends VideoLike,
  Stream extends StreamLike,
> {
  getDisplayMedia: (options: DisplayMediaStreamOptions) => Promise<Stream>;
  /** Plays the stream in a video element that the page never shows. */
  play: (stream: Stream) => Promise<Video>;
  /** Copies the video's current frame. */
  copyFrame: (video: Video, size: Size) => GameFrame["read"];
}

/** The time between two looks for the first frame, and the longest wait for it from the key press on. */
export const POLL_MS = 20;
export const FIRST_FRAME_MS = 3000;

const NO_PICTURE = "Windows gave no picture of the game window";

/** Settles as `work` does, or fails at `deadline`: Windows can start a capture that never gives a frame. */
async function before<T>(deadline: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(NO_PICTURE));
    }, deadline - Date.now());
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

function end(stream: StreamLike) {
  for (const track of stream.getTracks()) track.stop();
}

/**
 * Copies one frame of the game window, and ends the capture before it returns: the game's rules allow one reading of
 * the screen per key press.
 */
export async function captureFrame<
  Video extends VideoLike,
  Stream extends StreamLike,
>(env: CaptureEnvironment<Video, Stream>): Promise<GameFrame> {
  const deadline = Date.now() + FIRST_FRAME_MS;
  const asked = env.getDisplayMedia({ video: true, audio: false });
  const stream = await before(deadline, asked).catch((error: unknown) => {
    // A capture that starts after the deadline ends at once, and one that failed has nothing to end
    asked.then(end, () => {});
    throw error;
  });
  try {
    const video = await before(deadline, env.play(stream));
    while (video.videoWidth === 0 || video.videoHeight === 0) {
      if (Date.now() >= deadline) {
        throw new Error(NO_PICTURE);
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    const size = { width: video.videoWidth, height: video.videoHeight };
    return { size, read: env.copyFrame(video, size) };
  } finally {
    end(stream);
  }
}

function contextOf(width: number, height: number, reads: boolean) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: reads });
  if (context === null) throw new Error("the page has no 2D canvas");
  // Nearest neighbor scaling reads whole pixels of the frame, so a sample never mixes a cell with its border
  context.imageSmoothingEnabled = false;
  return { canvas, context };
}

/** Reads the game window once, through `getDisplayMedia()`, a video element and an offscreen canvas. */
export async function readGameWindow(): Promise<GameFrame> {
  return await captureFrame<HTMLVideoElement, MediaStream>({
    getDisplayMedia: async (options) =>
      await navigator.mediaDevices.getDisplayMedia(options),
    play: async (stream) => {
      const video = document.createElement("video");
      video.muted = true;
      video.srcObject = stream;
      await video.play();
      return video;
    },
    copyFrame: (video, size) => {
      const frame = contextOf(size.width, size.height, false);
      frame.context.drawImage(video, 0, 0);
      return (area) => {
        const width = Math.max(1, Math.round(area.width * area.scale));
        const height = Math.max(1, Math.round(area.height * area.scale));
        const { context } = contextOf(width, height, true);
        context.drawImage(
          frame.canvas,
          0,
          0,
          area.width,
          area.height,
          0,
          0,
          width,
          height,
        );
        return context.getImageData(0, 0, width, height);
      };
    },
  });
}
