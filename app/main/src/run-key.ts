/** The key of this run, which the server asks of every request but those for the files of the page. */

import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders, IncomingMessage } from "http";
import {
  codeIn,
  codeText,
  KEY_HEADER,
  linkPath,
  PAGE_LINK_ROUTE,
} from "../../ipc/page-link";
import type { HttpRoutes } from "./server";

/** How long a link works that the user opens or copies at once. */
export const LINK_LIFETIME_MS = 10 * 60_000;

const randomText = () => randomBytes(32).toString("base64url");

const isPageLink = (path: string) => path.split("?")[0] === PAGE_LINK_ROUTE;

/** The part of Electron's `Session` that `RunKey.giveTo()` uses. */
export interface HeaderSession {
  webRequest: {
    onBeforeSendHeaders: (
      filter: { urls: string[] },
      listener: (
        request: {
          url: string;
          webContents?: { getType: () => string };
          requestHeaders: Record<string, string>;
        },
        answer: (response: { requestHeaders: Record<string, string> }) => void,
      ) => void,
    ) => void;
  };
}

/**
 * Returns whether the server answers a request only with the key. A link of `RunKey` needs none, also as the POST that
 * gets the key, and neither does the GET or HEAD of a page file. `hasOwnRoute` returns whether a path is no page file.
 */
export function needsKey(
  { method, url = "/" }: Pick<IncomingMessage, "method" | "url">,
  hasOwnRoute: (path: string) => boolean,
): boolean {
  if (method === "POST" && isPageLink(url)) return false;
  if (method !== "GET" && method !== "HEAD") return true;
  // A route reads the address as it was sent or as a URL, whose parser resolves `..` segments
  const parsed = URL.parse(url, "http://127.0.0.1")?.pathname ?? url;
  return [url, parsed].some((path) => hasOwnRoute(path) && !isPageLink(path));
}

/** Makes a random key for one run, and gives it to main's own windows and to a page that a browser opens with a link. */
export class RunKey {
  private readonly key = randomText();
  /** The time at which each unused code ends. */
  private readonly unusedCodes = new Map<string, number>();
  /** The host and port of each page that main's windows load. */
  private readonly ownHosts = new Set<string>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Returns whether a request has the key, in its header or in the protocols that a browser names for a WebSocket. */
  isIn(headers: IncomingHttpHeaders): boolean {
    const protocols = headers["sec-websocket-protocol"] ?? "";
    const texts = protocols.split(",").map((protocol) => protocol.trim());
    return [String(headers[KEY_HEADER]), ...texts].some((text) =>
      this.isKey(text),
    );
  }

  private isKey(text: string): boolean {
    const given = Buffer.from(text);
    const expected = Buffer.from(this.key);
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  /** Adds the key to each request that main's windows send to the host and port of this page from now on. */
  giveTo(session: HeaderSession, pageUrl: string): void {
    this.ownHosts.add(new URL(pageUrl).host);
    session.webRequest.onBeforeSendHeaders(
      { urls: ["http://*/*", "ws://*/*"] },
      ({ url, webContents, requestHeaders }, answer) => {
        // A <webview> has the same session, and its type is "webview"
        const isOwn =
          webContents?.getType() === "window" &&
          this.ownHosts.has(new URL(url).host);
        answer({
          requestHeaders: isOwn
            ? { ...requestHeaders, [KEY_HEADER]: this.key }
            : requestHeaders,
        });
      },
    );
  }

  /** Returns the path of a link that gives the key to the first browser that opens it within this time, and to no other. */
  createLinkPath(lifetimeMs = LINK_LIFETIME_MS): string {
    const code = randomText();
    this.unusedCodes.set(code, this.now() + lifetimeMs);
    return linkPath(code);
  }

  /** Uses up a code, and returns whether it still worked. */
  private useCode(code: string): boolean {
    const end = this.unusedCodes.get(code) ?? 0;
    this.unusedCodes.delete(code);
    return this.now() < end;
  }

  /** Adds the route of the links. A link opens the page and leaves it the code, for which the page then gets the key once. */
  addLinkRoute(routes: HttpRoutes): void {
    routes.addListener("request", (req, res) => {
      const url = req.url ?? "/";
      if (!isPageLink(url)) return;
      const code = codeIn(url.split("?")[1] ?? "") ?? "";
      if (req.method !== "POST") {
        res.statusCode = 303;
        // A browser sends no server the part after the #
        res.setHeader("location", `/#${codeText(code)}`);
        res.end();
        return;
      }
      if (!this.useCode(code)) {
        res.statusCode = 403;
        res.end();
        return;
      }
      res.setHeader("content-type", "text/plain");
      res.setHeader("cache-control", "no-store");
      res.end(this.key);
    });
  }
}
