import { access, constants, stat } from "fs/promises";

/**
 * Returns the readable path whose file was written last, or `undefined` when none is readable.
 * Passes the message of each error other than a missing file to `onUnreadable`.
 */
export async function newestFile(
  entries: Iterable<string>,
  onUnreadable: (message: string) => void,
): Promise<string | undefined> {
  let newest: { path: string; written: number } | undefined;
  for (const path of entries) {
    try {
      await access(path, constants.R_OK);
      const { mtimeMs } = await stat(path);
      if (!newest || mtimeMs > newest.written) {
        newest = { path, written: mtimeMs };
      }
    } catch (error) {
      // Most of the default folders are missing, so a missing file is expected
      const { code, message } = error as NodeJS.ErrnoException;
      if (code !== "ENOENT") onUnreadable(message);
    }
  }
  return newest?.path;
}
