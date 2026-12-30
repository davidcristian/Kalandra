import type { FileHandle } from "fs/promises";

/** How much of the end of the log is searched. A long stay in one area fills it with chat. */
export const MAX_BYTES = 4 * 1024 * 1024;

// Each line has a date, a millisecond counter, a code and "[INFO Client 1234]" before its text.
// "Game Start" is the game's first line, after which the player is in no area.
const AREA_OR_START =
  /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2} \d+ [a-f0-9]+ \[\S+ \S+ \S+\] (?:(Generating level \d+ area ")|\[STARTUP\] Game Start)/;

/** Returns the log's line of the area the player is in, or null when the end of the log names none. */
export async function lastAreaLine(
  file: FileHandle,
  size: number,
): Promise<string | null> {
  const length = Math.min(size, MAX_BYTES);
  const { buffer, bytesRead } = await file.read(
    Buffer.alloc(length),
    0,
    length,
    size - length,
  );
  const lines = buffer.toString("utf8", 0, bytesRead).split("\n");
  // The part of the log that is read can start inside a line
  if (length < size) lines.shift();
  const line = lines.findLast((text) => AREA_OR_START.test(text));
  return line && AREA_OR_START.exec(line)?.[1] ? line.trim() : null;
}
