import type { FileHandle } from "fs/promises";

/** How much of the end of the log is searched. A long stay in one area fills it with chat. */
const MAX_BYTES = 4 * 1024 * 1024;

// "Game Start" is the game's first line, after which the player is in no area
const AREA_OR_START =
  /\] (?:(Generating level \d+ area ")|\[STARTUP\] Game Start)/;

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
  const line = buffer
    .toString("utf8", 0, bytesRead)
    .split("\n")
    .findLast((text) => AREA_OR_START.test(text));
  return line && AREA_OR_START.exec(line)?.[1] ? line.trim() : null;
}
