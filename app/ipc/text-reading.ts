/** A text in an image, with its place in pixels of the image. */
export interface TextWord {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A line of recognized text. Windows can join texts that are only beside each other in the image. */
export interface TextLine extends TextWord {
  words: TextWord[];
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
