import { shell } from "electron";
import { type Logger, logRejection } from "../RemoteLogger";

/** Returns whether an address is a web page. The system opens any other one with the program for it, such as a file. */
export function isWebLink(url: string): boolean {
  const protocol = URL.parse(url)?.protocol;
  return protocol === "https:" || protocol === "http:";
}

/** Opens a link of a page in the default browser. It opens no other address, and logs its scheme. */
export function openWebLink(
  url: string,
  logger: Pick<Logger, "write">,
  source: string,
): void {
  if (!isWebLink(url)) {
    const scheme = URL.parse(url)?.protocol ?? "not a URL";
    logger.write(
      `warn [${source}] Did not open a link that is not a web address (${scheme})`,
    );
    return;
  }
  shell.openExternal(url).catch(logRejection(logger, source, "open a link"));
}

/** The part of Electron's `WebContents` that `keepOnOwnPage()` uses. */
export interface LoadedPage {
  on: (
    event: "will-navigate",
    listener: (event: { preventDefault: () => void }, url: string) => void,
  ) => unknown;
  getURL: () => string;
}

/**
 * Keeps a window on the site that main loaded into it. A link without a new window, a file that the user drops on the
 * window or a script cannot load another site there, which would get the window's place over the game. A reload passes.
 */
export function keepOnOwnPage(
  page: LoadedPage,
  logger: Pick<Logger, "write">,
  source: string,
): void {
  page.on("will-navigate", (event, url) => {
    const target = URL.parse(url);
    const own = URL.parse(page.getURL());
    if (target !== null && own !== null && target.origin === own.origin) return;
    event.preventDefault();
    const named = target ? `${target.protocol}//${target.host}` : "not a URL";
    logger.write(
      `warn [${source}] Kept the page from loading another site (${named})`,
    );
  });
}
