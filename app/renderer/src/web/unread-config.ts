/**
 * Keeps the settings of a page that got no config.json from replacing the user's. Such a page starts with the default
 * settings, while another page can read the same file a moment later.
 */

import type { IpcEventPayload } from "@ipc/types";
import { Host } from "@/web/background/IPC";

const isFileUnread = () => Host.configProblem.value?.reason === "unreadable";

/** Sends the page's settings to main, which writes them unless this page got no config.json. */
export function sendConfig(contents: string): void {
  Host.sendEvent({
    name: "CLIENT->MAIN::save-config",
    payload: isFileUnread() ? { contents, isFileUnread: true } : { contents },
  });
}

/**
 * Returns whether this page takes the settings that another page saved. One that got no config.json has the user's
 * settings from then on, unless the other page got none either.
 */
export function takesConfig(
  saved: IpcEventPayload<"MAIN->CLIENT::config-changed">,
): boolean {
  if (saved.isFileUnread) return isFileUnread();
  if (isFileUnread()) Host.configProblem.value = null;
  return true;
}
