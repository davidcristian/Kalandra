/** Reads the text of images with the recognition built into Windows, `Windows.Media.Ocr`. */

import type { TextLine } from "../../../ipc/text-reading";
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

const LIST_GET_AT = method("GetAt", 6, ["uint32_t"]);
const LIST_GET_SIZE = method("get_Size", 7, [], "uint32_t");
const RESULT_GET_LINES = method("get_Lines", 6);
const LINE_GET_WORDS = method("get_Words", 6);
const LINE_GET_TEXT = method("get_Text", 7);
const WORD_GET_RECT = method("get_BoundingRect", 6, [], "uint8_t");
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

function readLine(scope: Scope, line: Pointer): TextLine {
  const words = readList(scope, scope.get(line, LINE_GET_WORDS), (word) => {
    const rect = Buffer.alloc(RECT_BYTES);
    fill(word, WORD_GET_RECT, rect);
    const top = rect.readFloatLE(4);
    return { top, bottom: top + rect.readFloatLE(12) };
  });
  return {
    text: textOf(line, LINE_GET_TEXT),
    top: Math.min(...words.map(({ top }) => top)),
    bottom: Math.max(...words.map(({ bottom }) => bottom)),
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
    return readList(scope, scope.get(result, RESULT_GET_LINES), (line) =>
      readLine(scope, line),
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
