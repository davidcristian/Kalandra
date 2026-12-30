import type { App, WebContents } from "electron";
import type { RequestSender } from "../../ipc/request-sender";

const APP_NAME = "kalandra";
const OVERLAY_SUFFIX = ` ${APP_NAME}-overlay`;

/**
 * Names the app `kalandra-main` in Electron's User-Agent. It must run before Electron is ready, so the built-in browser
 * sends the same one as a price check: Cloudflare accepts a passed bot check only with the User-Agent that passed it.
 */
export function nameUserAgent(app: Pick<App, "userAgentFallback">): void {
  app.userAgentFallback = app.userAgentFallback.replace(
    ` ${APP_NAME}/`,
    ` ${APP_NAME}-main/`,
  );
}

/** Returns the User-Agent of a request, which names what sends it: `kalandra-main` or `kalandra-appraiser`. */
export function userAgentOf(
  sender: RequestSender,
  app: Pick<App, "userAgentFallback">,
): string {
  return app.userAgentFallback.replace(
    ` ${APP_NAME}-main/`,
    ` ${APP_NAME}-${sender}/`,
  );
}

/** Adds `kalandra-overlay` to the User-Agent of the overlay window's page. A `<webview>` in the page does not get it. */
export function nameOverlayWindow(
  page: Pick<WebContents, "getUserAgent" | "setUserAgent">,
): void {
  page.setUserAgent(page.getUserAgent() + OVERLAY_SUFFIX);
}

/** Returns whether a request with this User-Agent comes from the overlay window's page. */
export function isOverlayUserAgent(userAgent: string | undefined): boolean {
  return userAgent?.endsWith(OVERLAY_SUFFIX) ?? false;
}
