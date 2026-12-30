/** Reads the text of images with the recognition built into Windows, `Windows.Media.Ocr`. */

import type { TextLine, TextWord } from "../../../ipc/text-reading";
import {
  fill,
  initialize,
  interfaceId,
  method,
  numberOf,
  type Pointer,
  Scope,
  textOf,
} from "./winrt";

// The slots and IDs are in winrt/windows.media.ocr.h, windows.globalization.h and windows.graphics.imaging.h of the Windows SDK
const OCR_ENGINE_STATICS = interfaceId("5bffa85a-3384-3540-9940-699120d428a8");
const TRY_CREATE_FROM_LANGUAGE = method("TryCreateFromLanguage", 9, ["void *"]);
const TRY_CREATE_FROM_USER = method("TryCreateFromUserProfileLanguages", 10);
const RECOGNIZE = method("RecognizeAsync", 6, ["void *"]);

const LANGUAGE_FACTORY = interfaceId("9b0252ac-0c27-44f8-b792-9793fb66c63e");
const CREATE_LANGUAGE = method("CreateLanguage", 6, ["void *"]);

const DECODER_STATICS = interfaceId("438ccb26-bcef-4e95-bad6-23a822e58d01");
const CREATE_DECODER = method("CreateAsync", 14, ["void *"]);
const BITMAP_FRAME = interfaceId("fe287c9a-420c-4963-87ad-691436e08383");
const GET_BITMAP = method("GetSoftwareBitmapConvertedAsync", 7, [
  "int32_t",
  "int32_t",
]);
const BGRA8 = 87;
const PREMULTIPLIED = 0;
const BITMAP_GET_WIDTH = method("get_PixelWidth", 8, [], "int32_t");
const BITMAP_GET_HEIGHT = method("get_PixelHeight", 9, [], "int32_t");

const LIST_GET_AT = method("GetAt", 6, ["uint32_t"]);
const LIST_GET_SIZE = method("get_Size", 7, [], "uint32_t");
const RESULT_GET_LINES = method("get_Lines", 6);
const RESULT_GET_ANGLE = method("get_TextAngle", 7);
const REFERENCE_GET_DOUBLE = method("get_Value", 6, [], "double");
const LINE_GET_WORDS = method("get_Words", 6);
const LINE_GET_TEXT = method("get_Text", 7);
const WORD_GET_RECT = method("get_BoundingRect", 6, [], "uint8_t");
const WORD_GET_TEXT = method("get_Text", 7);
/** The size of a Rect: x, y, width and height, each a float. */
const RECT_BYTES = 16;

// The recognizer of another language with the Latin alphabet reads the letters of these too
const LATIN = ["en-US", "en-GB", "de", "es", "fr", "pt"];

/** The name of each language that has an alphabet of its own, and the tag of its recognizer. */
const OTHER_ALPHABETS: Partial<Record<string, { name: string; tag: string }>> =
  {
    "ru": { name: "Russian", tag: "ru" },
    "ja": { name: "Japanese", tag: "ja" },
    "ko": { name: "Korean", tag: "ko" },
    "cmn-Hant": { name: "Traditional Chinese", tag: "zh-Hant" },
  };

/**
 * Returns the tags of the recognizers that can read a language, the best first, its name for the error, and whether
 * the one of the user's own languages can stand in.
 */
export function recognizers(language: string) {
  const other = OTHER_ALPHABETS[language];
  if (other) return { tags: [other.tag], name: other.name, orOwn: false };
  const own = LATIN.filter((tag) => tag.startsWith(language));
  return {
    tags: [...own, ...LATIN.filter((tag) => !own.includes(tag))],
    name: "English",
    orOwn: true,
  };
}

/** Returns the recognizer for the app's `language`, which `lasting` keeps. */
function createEngine(language: string, lasting: Scope): Pointer {
  const { tags, name, orOwn } = recognizers(language);
  const scope = new Scope();
  try {
    const engines = scope.statics(
      "Windows.Media.Ocr.OcrEngine",
      OCR_ENGINE_STATICS,
    );
    const languages = scope.statics(
      "Windows.Globalization.Language",
      LANGUAGE_FACTORY,
    );
    for (const tag of tags) {
      const wanted = scope.get(languages, CREATE_LANGUAGE, scope.string(tag));
      const engine = lasting.find(engines, TRY_CREATE_FROM_LANGUAGE, wanted);
      if (engine !== null) return engine;
    }
    const engine = orOwn ? lasting.find(engines, TRY_CREATE_FROM_USER) : null;
    if (engine !== null) return engine;
    throw new Error(`Windows has no text recognition installed for ${name}`);
  } finally {
    scope.close();
  }
}

/** Returns what `read` makes of each object in a list of Windows. */
function readList<T>(
  scope: Scope,
  list: Pointer,
  read: (item: Pointer) => T,
): T[] {
  return Array.from({ length: numberOf(list, LIST_GET_SIZE) }, (_, i) =>
    read(scope.get(list, LIST_GET_AT, i)),
  );
}

/** Moves the place of a word in the image that Windows turned to its place in the image that Windows got. */
type Turn = (word: TextWord) => TextWord;

/** Returns that move for an image. Windows turns an image by the angle that it sees in its text, also in a game's scene. */
function turnBack(scope: Scope, result: Pointer, bitmap: Pointer): Turn {
  const reference = scope.find(result, RESULT_GET_ANGLE);
  const degrees = reference ? numberOf(reference, REFERENCE_GET_DOUBLE) : 0;
  const sin = Math.sin((degrees * Math.PI) / 180);
  const cos = Math.cos((degrees * Math.PI) / 180);
  const width = numberOf(bitmap, BITMAP_GET_WIDTH);
  const height = numberOf(bitmap, BITMAP_GET_HEIGHT);
  return ({ text, left, right, top, bottom }) => {
    const x = (left + right - width) / 2;
    const y = (top + bottom - height) / 2;
    const moveX = x * cos - y * sin - x;
    const moveY = x * sin + y * cos - y;
    return {
      text,
      left: left + moveX,
      right: right + moveX,
      top: top + moveY,
      bottom: bottom + moveY,
    };
  };
}

function readWord(word: Pointer): TextWord {
  const rect = Buffer.alloc(RECT_BYTES);
  fill(word, WORD_GET_RECT, rect);
  const left = rect.readFloatLE(0);
  const top = rect.readFloatLE(4);
  return {
    text: textOf(word, WORD_GET_TEXT),
    left,
    right: left + rect.readFloatLE(8),
    top,
    bottom: top + rect.readFloatLE(12),
  };
}

function readLine(scope: Scope, line: Pointer, turn: Turn): TextLine {
  const words = readList(scope, scope.get(line, LINE_GET_WORDS), readWord).map(
    turn,
  );
  return {
    text: textOf(line, LINE_GET_TEXT),
    left: Math.min(...words.map(({ left }) => left)),
    right: Math.max(...words.map(({ right }) => right)),
    top: Math.min(...words.map(({ top }) => top)),
    bottom: Math.max(...words.map(({ bottom }) => bottom)),
    words,
  };
}

async function readImage(engine: Pointer, png: Buffer): Promise<TextLine[]> {
  const scope = new Scope();
  try {
    const decoder = await scope.wait(
      scope.statics("Windows.Graphics.Imaging.BitmapDecoder", DECODER_STATICS),
      CREATE_DECODER,
      scope.stream(png),
    );
    const frame = scope.as(decoder, BITMAP_FRAME);
    const bitmap = await scope.wait(frame, GET_BITMAP, BGRA8, PREMULTIPLIED);
    const result = await scope.wait(engine, RECOGNIZE, bitmap);
    const turn = turnBack(scope, result, bitmap);
    return readList(scope, scope.get(result, RESULT_GET_LINES), (line) =>
      readLine(scope, line, turn),
    );
  } finally {
    scope.close();
  }
}

/** Returns a function that reads the lines of a PNG image in the app's `language`. It throws when Windows has no recognizer for it. */
export function openRecognizer(
  language: string,
): (png: Buffer) => Promise<TextLine[]> {
  initialize();
  const engine = createEngine(language, new Scope());
  return async (png) => await readImage(engine, png);
}
