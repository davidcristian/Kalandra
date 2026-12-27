/** The process that reads text for `TextReader`: for each PNG image in base64, it answers with a `TextReading`. */

import type { TextReading } from "../../ipc/text-reading";

const { parentPort } = process;

function failure(error: unknown): TextReading {
  return { error: error instanceof Error ? error.message : String(error) };
}

async function open(
  language: string,
): Promise<(image: string) => Promise<TextReading>> {
  try {
    // Imported here, so a koffi that does not load is an answer too
    const { openRecognizer } = await import("./windowing/text-recognizer");
    const read = openRecognizer(language);
    return async (image) => ({
      lines: await read(Buffer.from(image, "base64")),
    });
  } catch (error) {
    return async () => failure(error);
  }
}

const reader = open(process.argv.at(-1) ?? "");

parentPort.on("message", ({ data }: { data: string }) => {
  void reader
    .then(async (read) => await read(data))
    .catch(failure)
    .then((reading) => {
      parentPort.postMessage(reading);
    }); // catch() turns every failure into an answer
});
