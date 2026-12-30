import { rm } from "fs/promises";
import * as path from "path";
import type { AppUpdater } from "electron-updater";

const SAME_IN_EVERY_COPY = "00000000-0000-0000-0000-000000000000";

/**
 * Stops electron-updater from giving this copy of the app a random number, which it stores and sends with each check.
 * The number is only for a release that a share of the copies gets, and the library has no setting that turns it off.
 */
export function shareUpdateId(updater: AppUpdater): void {
  Object.defineProperty(updater, "stagingUserIdPromise", {
    value: { value: Promise.resolve(SAME_IN_EVERY_COPY) },
  });
}

/** Deletes the number that an earlier version of the app stored in `userData`. */
export async function deleteUpdateId(userData: string): Promise<void> {
  await rm(path.join(userData, ".updaterId"), { force: true });
}
