/** A line of recognized text, with its place in pixels of the image. */
export interface TextLine {
  text: string;
  top: number;
  bottom: number;
}

export type TextReading = { lines: TextLine[] } | { error: string };

/** Asks main to read the text of a PNG image, in base64; the answer has the same `id`. */
export interface IpcReadText {
  name: "OVERLAY->MAIN::read-text";
  payload: { id: number; image: string };
}

export interface IpcTextRead {
  name: "MAIN->OVERLAY::text-read";
  payload: { id: number; result: TextReading };
}
