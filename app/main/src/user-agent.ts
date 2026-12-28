import type { App } from "electron";

const APP_NAME = "kalandra";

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
