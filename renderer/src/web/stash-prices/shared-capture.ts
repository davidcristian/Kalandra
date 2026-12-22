import {
  type CaptureEnvironment,
  type FrameSource,
  openGameCapture,
} from "./frame-source";

/** The frames per second that the shared capture asks for, as many as the stash detector reads. */
export const FRAME_RATE = 10;

/** How long the capture stays open unused: a zone change ends one feature's use of it and starts the other's. */
export const LINGER_MS = 2000;

interface Capture {
  opened: Promise<FrameSource>;
  users: number;
  timer?: ReturnType<typeof setTimeout>;
}

/** Returns an `open` that gives each caller the same capture, and closes it once nobody has used it for a while. */
export function shareCapture(
  open: () => Promise<FrameSource>,
): () => Promise<FrameSource> {
  let current: Capture | null = null;

  function drop(capture: Capture) {
    if (current === capture) current = null;
  }

  function release(capture: Capture, source: FrameSource) {
    capture.users -= 1;
    if (source.ended()) drop(capture);
    if (capture.users > 0) return;
    capture.timer = setTimeout(() => {
      drop(capture);
      source.close();
    }, LINGER_MS);
  }

  return async function openShared(): Promise<FrameSource> {
    const isReused = current !== null;
    const capture = (current ??= { opened: open(), users: 0 });
    clearTimeout(capture.timer);
    capture.users += 1;
    let source: FrameSource;
    try {
      source = await capture.opened;
    } catch (error) {
      drop(capture);
      throw error;
    }
    if (isReused && source.ended()) {
      release(capture, source);
      return await openShared();
    }
    let isOpen = true;
    return {
      size: source.size,
      read: source.read,
      ended: source.ended,
      close: () => {
        if (isOpen) release(capture, source);
        isOpen = false;
      },
    };
  };
}

/** Returns the page's way to capture: `getDisplayMedia()`, a video element and an offscreen canvas. */
function browserCapture(): CaptureEnvironment<HTMLVideoElement, MediaStream> {
  return {
    getDisplayMedia: async (options) =>
      await navigator.mediaDevices.getDisplayMedia(options),
    play: async (stream) => {
      const video = document.createElement("video");
      video.muted = true;
      video.srcObject = stream;
      await video.play();
      return video;
    },
    createContext: (width, height) => {
      const context = new OffscreenCanvas(width, height).getContext("2d", {
        willReadFrequently: true,
      });
      if (context === null) throw new Error("the page has no 2D canvas");
      return context;
    },
  };
}

/** Opens the app's one capture of the game window, which stash detection and the Expedition prices share. */
export const openCapture = shareCapture(
  async () => await openGameCapture(browserCapture(), FRAME_RATE),
);
