import type { TextReading } from "@ipc/text-reading";
import { Host } from "@/web/background/IPC";
import type { TextImage } from "./reward-text-image";

/** The wait for main's answer, longer than main lets the text recognition run. */
export const ANSWER_MS = 20_000;

let lastId = 0;

/** Returns an image as a PNG in base64, without writing it anywhere. */
export async function pngBase64(image: TextImage): Promise<string> {
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("the page has no 2D canvas");
  context.putImageData(
    new ImageData(image.data, image.width, image.height),
    0,
    0,
  );
  const png = await canvas.convertToBlob({ type: "image/png" });
  const bytes = new Uint8Array(await png.arrayBuffer());
  let binary = "";
  // One call with every byte as an argument overflows the stack
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

/** Asks main to read the text of an image. */
export async function readText(
  image: TextImage,
  encode: (image: TextImage) => Promise<string> = pngBase64,
): Promise<TextReading> {
  const encoded = await encode(image);
  const id = ++lastId;
  return await new Promise((resolve) => {
    const timer = setTimeout(() => {
      answer.abort();
      resolve({ error: "main did not answer" });
    }, ANSWER_MS);
    const answer = Host.onEvent("MAIN->OVERLAY::text-read", (event) => {
      if (event.id !== id) return;
      clearTimeout(timer);
      answer.abort();
      resolve(event.result);
    });
    Host.sendEvent({
      name: "OVERLAY->MAIN::read-text",
      payload: { id, image: encoded },
    });
  });
}
