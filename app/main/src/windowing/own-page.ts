import { clipboard, shell } from "electron";
import { type Logger, logRejection } from "../RemoteLogger";
import type { HeaderSession, RunKey } from "../run-key";

/** The part of Electron's `BrowserWindow` that `loadOwnPage()` uses. */
export interface OwnWindow {
  loadURL: (url: string) => Promise<void>;
  webContents: { session: HeaderSession };
}

/** Loads the app's page into a window, whose requests to the page's server have the key of the run. */
export async function loadOwnPage(
  window: OwnWindow,
  runKey: Pick<RunKey, "giveTo">,
  url: string,
): Promise<void> {
  runKey.giveTo(window.webContents.session, url);
  await window.loadURL(url);
}

/** Opens the app's page in the default browser through a link that works once. The log names the page without its code. */
export function openOwnPage(
  pageUrl: string,
  runKey: Pick<RunKey, "createLinkPath">,
  logger: Logger,
  source: string,
): void {
  shell
    .openExternal(`${pageUrl}${runKey.createLinkPath()}`)
    .catch(logRejection(logger, source, `open ${pageUrl}`));
}

/** Copies a link to the app's page that works once, for a browser that is not the default one. The log has no code. */
export function copyPageLink(
  pageUrl: string,
  runKey: Pick<RunKey, "createLinkPath">,
  logger: Logger,
  source: string,
): void {
  clipboard
    .writeText(`${pageUrl}${runKey.createLinkPath()}`)
    .catch(logRejection(logger, source, `copy a link to ${pageUrl}`));
}
