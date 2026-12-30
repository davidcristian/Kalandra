import type { Event, LoadURLOptions, WebPreferences } from "electron";
import { isTradeSiteUrl } from "../proxy";
import type { Logger } from "../RemoteLogger";
import { StopLog } from "./stop-log";

/** The preferences of a new `<webview>`. Electron's types leave out the one that `allowpopups` sets. */
interface WebviewPreferences extends WebPreferences {
  disablePopups?: boolean;
}

/** Every preference of a `<webview>`. One that is not here has Electron's default, such as the session of the app. */
const WEB_VIEW_PREFERENCES: WebviewPreferences = {
  allowRunningInsecureContent: false,
  contextIsolation: true,
  disablePopups: true,
  experimentalFeatures: false,
  nodeIntegration: false,
  nodeIntegrationInSubFrames: false,
  nodeIntegrationInWorker: false,
  plugins: false,
  sandbox: true,
  webSecurity: true,
  webviewTag: false,
};

/** What Electron needs of a `<webview>` beside its preferences. The rest are attributes, such as `useragent`. */
const KEPT_PARAMS = new Set(["instanceId", "src"]);

const ENCRYPTED = new Set(["https:", "wss:"]);

/** The part of Electron's `Session` that `keepWebViewsOnHttps()` uses. */
export interface RequestSession {
  webRequest: {
    onBeforeRequest: (
      filter: { urls: string[]; types: Array<"mainFrame" | "webSocket"> },
      listener: (
        request: { url: string; webContents?: { getType: () => string } },
        answer: (response: { cancel: boolean }) => void,
      ) => void,
    ) => void;
  };
}

/** The part of the `WebContents` of a `<webview>` that `keepPageOnHttps()` uses. */
export interface WebViewPage {
  loadURL: (url: string, options?: LoadURLOptions) => Promise<void>;
  on: (
    event: "will-navigate",
    listener: (event: { preventDefault: () => void }, url: string) => void,
  ) => unknown;
}

/** The part of the `WebContents` of a page with `<webview>` elements that `limitWebViews()` uses. */
export interface WebViewHost {
  session: RequestSession;
  on: {
    (
      event: "will-attach-webview",
      listener: (
        event: Pick<Event, "preventDefault">,
        webPreferences: WebviewPreferences,
        params: Record<string, string>,
      ) => void,
    ): unknown;
    (
      event: "did-attach-webview",
      listener: (event: unknown, page: WebViewPage) => void,
    ): unknown;
  };
}

function siteOf(url: URL | null): string {
  return url ? `${url.protocol}//${url.host}` : "an address that is not a URL";
}

/**
 * Gives a new `<webview>` the preferences of `WEB_VIEW_PREFERENCES`, whatever attributes the page sets, and blocks one
 * whose first address is not on a trade site.
 */
export function checkWebview(
  event: Pick<Event, "preventDefault">,
  webPreferences: WebviewPreferences,
  params: Record<string, string>,
  logger: Pick<Logger, "write">,
): void {
  // Electron reads both objects again after this event, so they change in place
  for (const name of Object.keys(webPreferences)) {
    Reflect.deleteProperty(webPreferences, name);
  }
  Object.assign(webPreferences, WEB_VIEW_PREFERENCES);
  for (const name of Object.keys(params)) {
    if (!KEPT_PARAMS.has(name)) Reflect.deleteProperty(params, name);
  }
  if (isTradeSiteUrl(params.src)) return;

  event.preventDefault();
  logger.write(
    `warn [Overlay] Blocked a web view that opens ${siteOf(URL.parse(params.src))}`,
  );
}

/**
 * Stops each page of a `<webview>` that is not `https:` before it loads, also one without a request, such as `blob:`. The
 * frames in the page can load one. A page can still replace itself with `about:blank`: Electron has no event that stops
 * that, and the blank page has the origin of the page that opened it.
 */
export function keepPageOnHttps(
  page: WebViewPage,
  logger: Pick<Logger, "write">,
): void {
  const isStopped = (address: string): boolean => {
    const url = URL.parse(address);
    if (url?.protocol === "https:") return false;
    logger.write(
      `warn [Overlay] Stopped a web view from loading ${siteOf(url)}`,
    );
    return true;
  };

  page.on("will-navigate", (event, address) => {
    if (isStopped(address)) event.preventDefault();
  });
  // Electron calls this method for each new `src` of the element, and emits no `will-navigate` for it
  const loadURL = page.loadURL.bind(page);
  page.loadURL = async (address, options) => {
    if (isStopped(address)) {
      throw new Error("A web view loads only https: pages");
    }
    await loadURL(address, options);
  };
}

/**
 * Cancels each request for the page of a `<webview>` that is not `https:`, also after a redirect, and each WebSocket that
 * is not `wss:`. The app's own `/events` is a `ws:` address, so no web view connects to it, whatever its User-Agent.
 */
export function keepWebViewsOnHttps(
  session: RequestSession,
  logger: Pick<Logger, "write">,
): void {
  // `keepPageOnHttps()` gets the first address of a load and no WebSocket. `did-start-navigation` has each load, but a
  // call of `stop()` there ends the process in Electron 44
  session.webRequest.onBeforeRequest(
    { urls: ["<all_urls>"], types: ["mainFrame", "webSocket"] },
    (request, answer) => {
      const url = URL.parse(request.url);
      const isStopped =
        request.webContents?.getType() === "webview" &&
        !ENCRYPTED.has(url?.protocol ?? "");
      if (isStopped) {
        logger.write(
          `warn [Overlay] Stopped a web view from loading ${siteOf(url)}`,
        );
      }
      answer({ cancel: isStopped });
    },
  );
}

/**
 * Applies the checks of this file to every `<webview>` of a page, from before it starts. `StopLog` limits the lines of all
 * of them together, with the clock `now` in milliseconds.
 */
export function limitWebViews(
  host: WebViewHost,
  logger: Pick<Logger, "write">,
  now?: () => number,
): void {
  const log = new StopLog(logger, now);
  host.on("will-attach-webview", (event, webPreferences, params) => {
    checkWebview(event, webPreferences, params, log);
  });
  host.on("did-attach-webview", (_event, page) => {
    keepPageOnHttps(page, log);
  });
  keepWebViewsOnHttps(host.session, log);
}
